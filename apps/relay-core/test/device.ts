/** A test device. Also the shortest example of a client that speaks the protocol. */
import { randomBytes } from "node:crypto";
import { authText, toBase64, toBase64Url, type ClientMessage, type RelayMessage } from "../src/index.ts";

export type Reply<T extends RelayMessage["t"]> = Extract<RelayMessage, { t: T }>;

export async function newKey() {
  const pair = (await crypto.subtle.generateKey({ name: "Ed25519" }, true, ["sign", "verify"])) as CryptoKeyPair;
  const key = toBase64Url(new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey)));
  const sign = async (host: string, circleId: string, nonce: string) =>
    toBase64Url(new Uint8Array(await crypto.subtle.sign({ name: "Ed25519" }, pair.privateKey, authText(host, circleId, nonce))));
  return { key, sign };
}
export type Key = Awaited<ReturnType<typeof newKey>>;

export const newCircleId = () => randomBytes(16).toString("base64url");
export const sealed = (size = 1024) => toBase64(randomBytes(size));

const open = new Set<WebSocket>();
/** Open connections keep the test process alive when the relay runs elsewhere. */
export function hangUp() { for (const ws of open) ws.close(); }

export class Device {
  private inbox: RelayMessage[] = [];
  private waiting: (() => void)[] = [];
  closed: { code: number } | undefined;
  ws: WebSocket;
  constructor(url: string) {
    this.ws = new WebSocket(url);
    open.add(this.ws);
    this.ws.onmessage = (e) => { this.inbox.push(e.data === "pong" ? { t: "ok", id: "pong" } : JSON.parse(String(e.data))); this.wake(); };
    this.ws.onclose = (e) => { open.delete(this.ws); this.closed = { code: e.code }; this.wake(); };
  }
  private wake() { for (const w of this.waiting.splice(0)) w(); }
  private async until<T>(find: () => T | undefined, what: string): Promise<T> {
    const deadline = Date.now() + 10_000;
    for (;;) {
      const found = find();
      if (found !== undefined) return found;
      if (Date.now() > deadline) throw new Error(`timed out waiting for ${what}`);
      await new Promise<void>((resolve) => { this.waiting.push(resolve); setTimeout(resolve, 500); });
    }
  }
  next<T extends RelayMessage["t"]>(t: T, id?: string): Promise<Reply<T>> {
    return this.until(() => {
      const i = this.inbox.findIndex((m) => m.t === t && (id === undefined || (m as { id?: string }).id === id));
      return i < 0 ? undefined : (this.inbox.splice(i, 1)[0] as Reply<T>);
    }, t);
  }
  whenClosed() { return this.until(() => this.closed, "close"); }
  has(t: RelayMessage["t"]) { return this.inbox.some((m) => m.t === t); }
  send(m: ClientMessage) { this.ws.send(JSON.stringify(m)); }
  private n = 0;
  /** Sends and waits for the reply: the answer itself, or the error code. */
  async ask<T extends RelayMessage["t"] = "ok">(m: ClientMessage, reply: T = "ok" as T): Promise<Reply<T>> {
    const id = `q${++this.n}`;
    this.send({ ...m, id });
    return this.until(() => {
      const i = this.inbox.findIndex((r) => (r.t === reply || r.t === "error") && (r as { id?: string }).id === id);
      if (i < 0) return undefined;
      const r = this.inbox.splice(i, 1)[0]!;
      if (r.t === "error") throw new Error(r.code);
      return r as Reply<T>;
    }, `${reply} to ${m.t}`);
  }
}

export async function connect(base: string, circleId: string, who: Key) {
  const url = new URL(`/v1/circles/${circleId}/ws`, base);
  const device = new Device(url.href.replace(/^http/, "ws"));
  const { nonce } = await device.next("challenge");
  device.send({ t: "auth", key: who.key, sig: await who.sign(url.host, circleId, nonce) });
  return { device, ready: await device.next("ready") };
}
