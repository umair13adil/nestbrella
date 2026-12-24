import { createServer, type IncomingMessage, type Server } from "node:http";
import { pathToFileURL } from "node:url";
import { WebSocket, WebSocketServer } from "ws";
import { CIRCLE_ID, CircleRelay, newSocketState, type Socket, type SocketState } from "../../relay-core/src/index.ts";
import { fileStorage, type Storage } from "./storage.ts";

export interface Options {
  dataDir: string;
  creation: { open: boolean; token?: string };
  /** Set only behind a reverse proxy that writes X-Forwarded-For itself. */
  trustProxy: boolean;
}

const CONNECTS_PER_MINUTE = 300;
const MAX_FRAME_BYTES = 32 * 1024;
const MAX_UNSENT_BYTES = 8 * 1024 * 1024;

class Conn implements Socket {
  readonly raw: WebSocket;
  state: SocketState;
  alive = true;
  /** Messages are handled one after the other, as they are in a Durable Object. */
  queue: Promise<void> = Promise.resolve();
  constructor(raw: WebSocket, state: SocketState) { this.raw = raw; this.state = state; }
  send(text: string): void {
    if (this.raw.readyState !== WebSocket.OPEN) return;
    // A reader this slow would fill the relay's memory. It can reconnect and pull.
    if (this.raw.bufferedAmount > MAX_UNSENT_BYTES) return this.raw.terminate();
    this.raw.send(text);
  }
  close(code: number, reason: string): void { this.raw.close(code, reason); }
}

/** A circle in memory: its open file and its sockets. Closed when the last socket leaves. */
class Room {
  readonly conns = new Set<Conn>();
  readonly relay: CircleRelay;
  private file: ReturnType<Storage["open"]>;
  constructor(circleId: string, storage: Storage, creation: Options["creation"]) {
    this.relay = new CircleRelay({
      open: (create) => (this.file ??= storage.open(circleId, create))?.db,
      sockets: () => [...this.conns].filter((c) => c.raw.readyState === WebSocket.OPEN),
      now: () => Date.now(),
      scheduleSweep: () => {}, // the server sweeps every circle on a timer
      creation,
    });
  }
  dispose(): void { this.file?.close(); this.file = undefined; }
}

export function createRelayServer(options: Options): { server: Server; stop(): void } {
  const storage = fileStorage(options.dataDir);
  const rooms = new Map<string, Room>();
  const wss = new WebSocketServer({ noServer: true, maxPayload: MAX_FRAME_BYTES, perMessageDeflate: false });
  const connects = new Map<string, number>();

  const server = createServer((req, res) => {
    if (req.method === "GET" && req.url === "/health") {
      res.writeHead(200, { "content-type": "application/json" }).end('{"ok":true,"v":1}');
    } else {
      res.writeHead(404).end();
    }
  });

  server.on("upgrade", (req, tcp, head) => {
    tcp.on("error", () => tcp.destroy());
    const deny = (status: string) => { tcp.end(`HTTP/1.1 ${status}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`); };
    const circleId = /^\/v1\/circles\/([^/?]+)\/ws$/.exec(req.url ?? "")?.[1];
    if (!circleId || !CIRCLE_ID.test(circleId)) return deny("404 Not Found");
    const address = addressOf(req, options.trustProxy);
    const seen = (connects.get(address) ?? 0) + 1;
    connects.set(address, seen);
    if (seen > CONNECTS_PER_MINUTE) return deny("429 Too Many Requests");
    wss.handleUpgrade(req, tcp, head, (ws) => open(circleId, req.headers.host ?? "", ws));
  });

  function open(circleId: string, host: string, ws: WebSocket): void {
    let room = rooms.get(circleId);
    if (!room) rooms.set(circleId, (room = new Room(circleId, storage, options.creation)));
    const current = room;
    const conn = new Conn(ws, newSocketState(circleId, host, Date.now()));
    current.conns.add(conn);
    ws.on("pong", () => { conn.alive = true; });
    ws.on("error", () => ws.terminate());
    ws.on("message", (data, binary) => {
      conn.alive = true;
      const text = binary ? new ArrayBuffer(0) : data.toString();
      if (text === "ping") return conn.send("pong");
      conn.queue = conn.queue.then(() => current.relay.message(conn, text)).catch((e: unknown) => {
        // The error's name only: a message could quote stored data.
        console.error("relay error:", e instanceof Error ? e.name : "unknown");
        conn.close(1011, "error");
      });
    });
    ws.on("close", () => {
      void conn.queue.then(() => {
        current.conns.delete(conn);
        if (current.conns.size === 0 && rooms.get(circleId) === current) {
          rooms.delete(circleId);
          current.dispose();
        }
      });
    });
    current.relay.connect(conn);
  }

  function sweep(): void {
    for (const circleId of storage.circles()) {
      const active = rooms.get(circleId);
      // One damaged file must not stop the other circles.
      try {
        const room = active ?? new Room(circleId, storage, options.creation);
        try { room.relay.sweep(); } finally { if (!active) room.dispose(); }
      } catch (e) { console.error("sweep error:", e instanceof Error ? e.name : "unknown"); }
    }
  }

  const timers = [
    setInterval(() => connects.clear(), 60_000),
    setInterval(sweep, 6 * 3_600_000),
    setInterval(() => {
      for (const room of rooms.values()) for (const c of room.conns) {
        if (!c.alive) { c.raw.terminate(); continue; }
        c.alive = false;
        c.raw.ping();
      }
    }, 45_000),
  ];
  sweep();
  return {
    server,
    stop() {
      timers.forEach(clearInterval);
      server.close();
      server.closeAllConnections();
      for (const room of rooms.values()) for (const c of room.conns) c.raw.terminate();
    },
  };
}

function addressOf(req: IncomingMessage, trustProxy: boolean): string {
  const forwarded = trustProxy ? String(req.headers["x-forwarded-for"] ?? "").split(",").at(-1)?.trim() : "";
  return forwarded || req.socket.remoteAddress || "";
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { PORT = "8787", DATA_DIR = "./data", CREATE_TOKEN, OPEN_CREATION, TRUST_PROXY } = process.env;
  if (!CREATE_TOKEN && OPEN_CREATION !== "true") console.warn("Nobody can create circles yet: set CREATE_TOKEN, or OPEN_CREATION=true.");
  const { server, stop } = createRelayServer({
    dataDir: DATA_DIR,
    creation: { open: OPEN_CREATION === "true", token: CREATE_TOKEN || undefined },
    trustProxy: TRUST_PROXY === "true",
  });
  server.listen(Number(PORT), () => console.log(`Nestbrella relay on port ${PORT}`));
  for (const signal of ["SIGINT", "SIGTERM"] as const) process.once(signal, stop);
}
