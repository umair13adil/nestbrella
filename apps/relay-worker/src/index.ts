import { DurableObject } from "cloudflare:workers";
import { CIRCLE_ID, CircleRelay, newSocketState, type Db, type Socket, type SocketState, type SqlValue } from "../../relay-core/src/index.ts";

interface Env {
  CIRCLES: DurableObjectNamespace<CircleObject>;
  CONNECTS: RateLimit;
  OPEN_CREATION: string;
  CREATE_TOKEN?: string;
}

const DAY = 24 * 3_600_000;

export default {
  async fetch(request, env): Promise<Response> {
    const { pathname } = new URL(request.url);
    if (pathname === "/health") return Response.json({ ok: true, v: 1 });
    const circleId = /^\/v1\/circles\/([^/]+)\/ws$/.exec(pathname)?.[1];
    if (!circleId || !CIRCLE_ID.test(circleId)) return new Response(null, { status: 404 });
    if (request.headers.get("Upgrade")?.toLowerCase() !== "websocket") return new Response(null, { status: 426 });
    const { success } = await env.CONNECTS.limit({ key: request.headers.get("CF-Connecting-IP") ?? "" });
    if (!success) return new Response(null, { status: 429 });
    return env.CIRCLES.getByName(circleId).fetch(request);
  },
} satisfies ExportedHandler<Env>;

function wrap(ws: WebSocket): Socket {
  return {
    raw: ws,
    get state() { return ws.deserializeAttachment() as SocketState; },
    set state(value) { ws.serializeAttachment(value); },
    send: (text) => { if (ws.readyState === WebSocket.OPEN) ws.send(text); },
    close: (code, reason) => { if (ws.readyState === WebSocket.OPEN) ws.close(code, reason); },
  };
}

/** One circle. Sleeps between messages while its sockets stay open. */
export class CircleObject extends DurableObject<Env> {
  private relay: CircleRelay;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    const { sql } = ctx.storage;
    const db: Db = {
      run: (query, ...params) => { sql.exec(query, ...params.map(bind)); },
      rows: (query, ...params) => sql.exec(query, ...params.map(bind)),
      transaction: (fn) => ctx.storage.transactionSync(fn),
    };
    this.relay = new CircleRelay({
      // Connecting to a circle that does not exist must not write anything.
      open: (create) => (create || sql.exec("SELECT 1 FROM sqlite_master WHERE name = 'circle'").toArray().length > 0 ? db : undefined),
      sockets: () => ctx.getWebSockets().filter((ws) => ws.readyState === WebSocket.OPEN).map(wrap),
      now: () => Date.now(),
      scheduleSweep: () => { void ctx.storage.setAlarm(Date.now() + DAY); },
      creation: { open: env.OPEN_CREATION === "true", token: env.CREATE_TOKEN },
    });
    // Keeps connections alive without waking the object.
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong"));
  }

  override async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    const circleId = url.pathname.split("/")[3]!;
    const { 0: client, 1: server } = new WebSocketPair();
    this.ctx.acceptWebSocket(server);
    const socket = wrap(server);
    socket.state = newSocketState(circleId, url.host, Date.now());
    this.relay.connect(socket);
    return new Response(null, { status: 101, webSocket: client });
  }

  override async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): Promise<void> {
    await this.relay.message(wrap(ws), message);
  }

  override async webSocketClose(ws: WebSocket): Promise<void> {
    if (ws.readyState !== WebSocket.CLOSED) ws.close();
  }

  override async alarm(): Promise<void> {
    if (this.relay.sweep()) await this.ctx.storage.setAlarm(Date.now() + DAY);
  }
}

const bind = (v: SqlValue) => (v instanceof Uint8Array ? (v.buffer.slice(v.byteOffset, v.byteOffset + v.byteLength) as ArrayBuffer) : v);
