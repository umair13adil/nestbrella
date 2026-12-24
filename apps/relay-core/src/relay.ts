/**
 * One circle on a relay. The Worker runs this in a Durable Object and the Docker relay runs it
 * over one SQLite file per circle, so both behave the same.
 */
import {
  authText, CLOSE, fromBase64Url, parseClientMessage, readCiphertext, sha256, toBase64, toBase64Url,
  type ClientMessage, type ErrorCode, type JoinRequest, type RelayEnvelope, type RelayMessage, type Standing,
} from "../../../packages/protocol/src/index.ts";

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

export const LIMITS = {
  /** Longest message a client may send, in characters. Fits 16 KB of ciphertext as base64. */
  messageChars: 24_000,
  retentionMs: 30 * DAY,
  inviteMaxMs: 30 * DAY,
  inviteMaxUses: 500,
  joinMs: 7 * DAY,
  pendingJoins: 50,
  members: 1000,
  events: 20_000,
  snapshotParts: 64,
  pageEvents: 100,
  pageBytes: 512 * 1024,
  pushesPerKeyPerHour: 120,
  pushesPerCirclePerHour: 3000,
  /** Messages of any kind on one socket in ten seconds. */
  messagesPerTenSeconds: 100,
  socketsPerKey: 5,
  /** Sockets that have not proved they belong to a member. The oldest goes first. */
  strangers: 100,
} as const;

export type SqlValue = string | number | null | Uint8Array;
export type Row = Record<string, unknown>;

export interface Db {
  run(sql: string, ...params: SqlValue[]): void;
  /** Lazy, so a caller can stop early without reading the rest. */
  rows(sql: string, ...params: SqlValue[]): Iterable<Row>;
  transaction<T>(fn: () => T): T;
}

/** Survives hibernation, so it must stay small and serialisable. */
export interface SocketState {
  circleId: string;
  host: string;
  openedAt: number;
  /** Present until the device has answered the challenge. */
  nonce?: string;
  key?: string;
  member?: boolean;
}

export interface Socket {
  /** The platform's own socket. Tells connections apart when a platform wraps one twice. */
  readonly raw: object;
  state: SocketState;
  send(text: string): void;
  close(code: number, reason: string): void;
}

export interface Platform {
  /** The circle's storage. Without `create`, undefined when nobody has created the circle. */
  open(create: boolean): Db | undefined;
  /** Open sockets only. */
  sockets(): Iterable<Socket>;
  now(): number;
  /** Ask for sweep() to be called about a day from now. */
  scheduleSweep(): void;
  creation: { open: boolean; token?: string };
}

/**
 * Everything a relay stores. No secondary indexes: each one adds a billed row to every write.
 * `approver` says which keys may admit others. It is not a circle role, and clients must not
 * treat it as one: roles live in the signed log that the relay cannot read.
 */
export const SCHEMA = [
  "CREATE TABLE circle (id INTEGER PRIMARY KEY CHECK (id = 1), closed INTEGER NOT NULL, floor INTEGER NOT NULL)",
  "CREATE TABLE members (key TEXT PRIMARY KEY, approver INTEGER NOT NULL, welcome BLOB) WITHOUT ROWID",
  "CREATE TABLE events (seq INTEGER PRIMARY KEY, epoch INTEGER NOT NULL, received_at INTEGER NOT NULL, key TEXT NOT NULL, ciphertext BLOB NOT NULL)",
  "CREATE TABLE invites (hash TEXT PRIMARY KEY, expires_at INTEGER NOT NULL, uses INTEGER NOT NULL) WITHOUT ROWID",
  "CREATE TABLE joins (key TEXT PRIMARY KEY, received_at INTEGER NOT NULL, ciphertext BLOB NOT NULL) WITHOUT ROWID",
  "CREATE TABLE snapshots (sid TEXT NOT NULL, part INTEGER NOT NULL, parts INTEGER NOT NULL, through INTEGER NOT NULL, epoch INTEGER NOT NULL, ciphertext BLOB NOT NULL, PRIMARY KEY (sid, part)) WITHOUT ROWID",
];

class Refused extends Error {
  code: ErrorCode;
  constructor(code: ErrorCode) { super(code); this.code = code; }
}
function refuse(code: ErrorCode): never { throw new Refused(code); }

/** Workers return ArrayBuffer for a blob, Node returns Uint8Array. */
const blobText = (v: unknown) => toBase64(new Uint8Array(v as ArrayBuffer));

export class CircleRelay {
  private platform: Platform;
  private db: Db | undefined;
  private recent: { key: string; at: number }[] | undefined;
  private traffic = new WeakMap<object, { since: number; count: number }>();

  constructor(platform: Platform) {
    this.platform = platform;
    this.db = platform.open(false);
  }

  /** The caller has accepted the socket and set state from newSocketState(). */
  connect(socket: Socket): void {
    const strangers = [...this.platform.sockets()].filter((s) => !s.state.member);
    if (strangers.length > LIMITS.strangers) {
      strangers.sort((a, b) => a.state.openedAt - b.state.openedAt);
      for (const s of strangers.slice(0, strangers.length - LIMITS.strangers)) s.close(CLOSE.busy, "busy");
    }
    send(socket, { t: "challenge", v: 1, nonce: socket.state.nonce! });
  }

  async message(socket: Socket, raw: string | ArrayBuffer): Promise<void> {
    if (this.flooding(socket.raw)) return socket.close(CLOSE.flood, "flood");
    if (typeof raw !== "string") return send(socket, { t: "error", code: "bad-message" });
    if (raw.length > LIMITS.messageChars) return socket.close(CLOSE.tooBig, "too-big");
    const m = parseClientMessage(raw);
    if (!m) return send(socket, { t: "error", code: "bad-message" });
    try {
      if (m.t === "auth") await this.auth(socket, m.key, m.sig);
      else await this.handle(socket, m);
    } catch (e) {
      if (!(e instanceof Refused)) throw e;
      send(socket, { t: "error", ...withId(m), code: e.code });
      if (e.code === "bad-auth") socket.close(CLOSE.badAuth, "bad-auth");
    }
  }

  /** Daily clean-up. Returns false when there is nothing left to come back for. */
  sweep(): boolean {
    const db = this.db;
    if (!db || this.circle().closed) return false;
    const now = this.platform.now();
    db.transaction(() => {
      db.run("DELETE FROM invites WHERE expires_at <= ? OR uses <= 0", now);
      db.run("DELETE FROM joins WHERE received_at <= ?", now - LIMITS.joinMs);
      this.purge(now - LIMITS.retentionMs);
    });
    return true;
  }

  private async auth(socket: Socket, key: string, sig: string): Promise<void> {
    const { nonce, host, circleId } = socket.state;
    if (!nonce) refuse("bad-auth");
    socket.state = { ...socket.state, nonce: undefined };
    let valid = false;
    try {
      const publicKey = await crypto.subtle.importKey("raw", fromBase64Url(key), { name: "Ed25519" }, false, ["verify"]);
      valid = await crypto.subtle.verify({ name: "Ed25519" }, publicKey, fromBase64Url(sig), authText(host, circleId, nonce));
    } catch { /* not a usable key */ }
    if (!valid) refuse("bad-auth");
    const same = [...this.platform.sockets()].filter((s) => s.state.key === key);
    if (same.length >= LIMITS.socketsPerKey) {
      same.sort((a, b) => a.state.openedAt - b.state.openedAt)[0]!.close(CLOSE.busy, "busy");
    }
    socket.state = { ...socket.state, key };
    this.sendReady(socket);
  }

  private async handle(socket: Socket, m: Exclude<ClientMessage, { t: "auth" }>): Promise<void> {
    const me = socket.state.key;
    if (!me) refuse("not-authenticated");
    if (m.t === "create") return this.create(socket, me, m);
    // Hash first: from here to the reply nothing waits, so checks and writes cannot interleave.
    const ticketHash = m.t === "join" ? await sha256(m.ticket) : "";
    const db = this.db;
    if (!db) refuse("no-circle");
    if (this.circle().closed) refuse("circle-closed");
    const ok = (more: { relaySeq?: number; receivedAt?: number } = {}) => send(socket, { t: "ok", ...withId(m), ...more });

    if (m.t === "join") {
      this.join(db, socket, me, ticketHash, m.ciphertext);
      return ok();
    }

    const mine = one(db, "SELECT approver FROM members WHERE key = ?", me);
    if (!mine) refuse("not-allowed");
    switch (m.t) {
      case "push": {
        const event = this.push(db, socket.state.circleId, me, m.epoch, m.ciphertext);
        ok({ relaySeq: event.relaySeq, receivedAt: event.receivedAt });
        this.toMembers({ t: "event", event }, socket);
        return;
      }
      case "pull": return this.pull(db, socket, m.after, m.id);
      case "get-snapshot": return this.sendSnapshot(db, socket, m.id);
      case "welcomed":
        db.run("UPDATE members SET welcome = NULL WHERE key = ? AND welcome IS NOT NULL", me);
        return ok();
      case "remove":
        if (m.key !== me && !mine.approver) refuse("not-allowed");
        db.transaction(() => {
          db.run("DELETE FROM members WHERE key = ?", m.key);
          this.requireApprover(db);
        });
        ok();
        for (const s of this.socketsOf(m.key)) s.close(CLOSE.removed, "removed");
        return;
    }

    if (!mine.approver) refuse("not-allowed");
    switch (m.t) {
      case "approve":
        this.approve(db, m.key, m.approver, m.welcome);
        ok();
        for (const s of this.socketsOf(m.key)) this.sendReady(s);
        return this.toApprovers(db, { t: "join-done", key: m.key });
      case "reject":
        db.run("DELETE FROM joins WHERE key = ?", m.key);
        ok();
        for (const s of this.socketsOf(m.key)) if (!s.state.member) s.close(CLOSE.removed, "rejected");
        return this.toApprovers(db, { t: "join-done", key: m.key });
      case "joins": {
        const oldest = this.platform.now() - LIMITS.joinMs;
        const joins = [...db.rows("SELECT * FROM joins WHERE received_at > ?", oldest)].map(readJoin);
        return send(socket, { t: "joins", ...withId(m), joins });
      }
      case "invite": {
        const now = this.platform.now();
        if (m.expiresAt <= now || m.expiresAt > now + LIMITS.inviteMaxMs || m.uses < 1 || m.uses > LIMITS.inviteMaxUses) refuse("bad-message");
        db.run("INSERT OR REPLACE INTO invites (hash, expires_at, uses) VALUES (?, ?, ?)", m.ticketHash, m.expiresAt, m.uses);
        return ok();
      }
      case "revoke-invite":
        db.run("DELETE FROM invites WHERE hash = ?", m.ticketHash);
        return ok();
      case "put-snapshot":
        this.putSnapshot(db, m);
        return ok();
      case "close":
        db.transaction(() => {
          for (const table of ["members", "events", "invites", "joins", "snapshots"]) db.run(`DELETE FROM ${table}`);
          // The marker stays, so a former member cannot create the same circle again and pose as it.
          db.run("UPDATE circle SET closed = 1");
        });
        this.recent = undefined;
        ok();
        for (const s of this.platform.sockets()) s.close(CLOSE.closed, "closed");
        return;
    }
  }

  private async create(socket: Socket, me: string, m: { id?: string; token?: string }): Promise<void> {
    const { open, token } = this.platform.creation;
    // Comparing hashes keeps the time taken independent of how much of the token was right.
    const allowed = open || (!!token && !!m.token && (await sha256(m.token)) === (await sha256(token)));
    if (!allowed) refuse("creation-closed");
    if (this.db) refuse(this.circle().closed ? "circle-closed" : "circle-exists");
    const db = this.platform.open(true)!;
    db.transaction(() => {
      for (const sql of SCHEMA) db.run(sql);
      db.run("INSERT INTO circle (id, closed, floor) VALUES (1, 0, 0)");
      db.run("INSERT INTO members (key, approver) VALUES (?, 1)", me);
    });
    this.db = db;
    this.platform.scheduleSweep();
    send(socket, { t: "ok", ...withId(m) });
    this.sendReady(socket);
  }

  private join(db: Db, socket: Socket, me: string, hash: string, ciphertext: string): void {
    const bytes = readCiphertext(ciphertext) ?? refuse("bad-message");
    if (one(db, "SELECT 1 AS x FROM members WHERE key = ?", me)) refuse("not-allowed");
    const now = this.platform.now();
    // A reconnecting device may ask again. That must not use the invite twice.
    if (one(db, "SELECT 1 AS x FROM joins WHERE key = ? AND received_at > ?", me, now - LIMITS.joinMs)) return;
    if (!one(db, "SELECT 1 AS x FROM invites WHERE hash = ? AND expires_at > ? AND uses > 0", hash, now)) refuse("invite-invalid");
    if (num(db, "SELECT count(*) AS n FROM joins") >= LIMITS.pendingJoins) refuse("too-many-joins");
    const at = toMinute(now);
    db.transaction(() => {
      db.run("UPDATE invites SET uses = uses - 1 WHERE hash = ?", hash);
      db.run("INSERT OR REPLACE INTO joins (key, received_at, ciphertext) VALUES (?, ?, ?)", me, at, bytes);
    });
    this.toApprovers(db, { t: "join", join: { key: me, receivedAt: at, ciphertext } });
    this.sendReady(socket);
  }

  private approve(db: Db, key: string, approver: boolean, welcome: string | undefined): void {
    const bytes = welcome === undefined ? null : readCiphertext(welcome) ?? refuse("bad-message");
    const known = one(db, "SELECT 1 AS x FROM members WHERE key = ?", key);
    if (!known && num(db, "SELECT count(*) AS n FROM members") >= LIMITS.members) refuse("too-many-members");
    db.transaction(() => {
      db.run(
        `INSERT INTO members (key, approver, welcome) VALUES (?, ?, ?)
         ON CONFLICT (key) DO UPDATE SET approver = excluded.approver, welcome = coalesce(excluded.welcome, welcome)`,
        key, approver ? 1 : 0, bytes,
      );
      db.run("DELETE FROM joins WHERE key = ?", key);
      this.requireApprover(db);
    });
  }

  /** A circle that nobody can approve for is stuck, so the last approver has to hand over or close it. */
  private requireApprover(db: Db): void {
    if (!one(db, "SELECT 1 AS x FROM members WHERE approver = 1 LIMIT 1")) refuse("last-approver");
  }

  private push(db: Db, circleId: string, me: string, epoch: number, ciphertext: string): RelayEnvelope {
    const bytes = readCiphertext(ciphertext) ?? refuse("bad-message");
    const now = this.platform.now();
    const recent = this.recentPushes(db, now);
    if (recent.length >= LIMITS.pushesPerCirclePerHour || recent.filter((r) => r.key === me).length >= LIMITS.pushesPerKeyPerHour) {
      refuse("rate-limited");
    }
    if (this.last(db) - this.circle().floor >= LIMITS.events) {
      db.transaction(() => this.purge(now));
      if (this.last(db) - this.circle().floor >= LIMITS.events) refuse("circle-full");
    }
    const relaySeq = this.last(db) + 1;
    const receivedAt = toMinute(now);
    db.run("INSERT INTO events (seq, epoch, received_at, key, ciphertext) VALUES (?, ?, ?, ?, ?)", relaySeq, epoch, receivedAt, me, bytes);
    recent.push({ key: me, at: receivedAt });
    return { circleId, epoch, relaySeq, receivedAt, relayAuthKey: me, ciphertext };
  }

  private pull(db: Db, socket: Socket, after: number, id: string | undefined): void {
    const events: RelayEnvelope[] = [];
    let size = 0;
    let more = false;
    for (const r of db.rows("SELECT * FROM events WHERE seq > ? ORDER BY seq", after)) {
      if (events.length >= LIMITS.pageEvents || size >= LIMITS.pageBytes) { more = true; break; }
      const ciphertext = blobText(r.ciphertext);
      size += ciphertext.length;
      events.push({
        circleId: socket.state.circleId, epoch: Number(r.epoch), relaySeq: Number(r.seq),
        receivedAt: Number(r.received_at), relayAuthKey: String(r.key), ciphertext,
      });
    }
    send(socket, { t: "events", ...withId({ id }), events, floor: this.circle().floor, more });
  }

  /** Parts arrive in order. Starting a new upload drops an unfinished one, so half a snapshot is never kept. */
  private putSnapshot(db: Db, m: Extract<ClientMessage, { t: "put-snapshot" }>): void {
    const bytes = readCiphertext(m.ciphertext) ?? refuse("bad-message");
    if (m.parts < 1 || m.parts > LIMITS.snapshotParts || m.part >= m.parts || m.through > this.last(db)) refuse("bad-message");
    const current = this.snapshot(db);
    if (current && (current.sid === m.sid || current.through > m.through)) refuse("snapshot-stale");
    db.transaction(() => {
      if (m.part === 0) db.run("DELETE FROM snapshots WHERE sid <> ?", current?.sid ?? "");
      else {
        const stored = num(db, "SELECT count(*) AS n FROM snapshots WHERE sid = ? AND parts = ? AND through = ?", m.sid, m.parts, m.through);
        if (stored !== m.part) refuse("snapshot-restart");
      }
      db.run("INSERT INTO snapshots (sid, part, parts, through, epoch, ciphertext) VALUES (?, ?, ?, ?, ?, ?)", m.sid, m.part, m.parts, m.through, m.epoch, bytes);
      if (m.part === m.parts - 1) db.run("DELETE FROM snapshots WHERE sid <> ?", m.sid);
    });
  }

  private sendSnapshot(db: Db, socket: Socket, id: string | undefined): void {
    const current = this.snapshot(db) ?? refuse("no-snapshot");
    for (const r of db.rows("SELECT * FROM snapshots WHERE sid = ? ORDER BY part", current.sid)) {
      send(socket, {
        t: "snapshot", ...withId({ id }), through: current.through, part: Number(r.part), parts: Number(r.parts),
        epoch: Number(r.epoch), ciphertext: blobText(r.ciphertext),
      });
    }
  }

  private snapshot(db: Db): { sid: string; through: number } | undefined {
    const r = one(db, "SELECT sid, through FROM snapshots WHERE part = parts - 1");
    return r && { sid: String(r.sid), through: Number(r.through) };
  }

  /** Deletes events up to a time, but only those that a finished snapshot already covers. */
  private purge(before: number): void {
    const db = this.db!;
    const current = this.snapshot(db);
    if (!current) return;
    const r = one(db, "SELECT max(seq) AS n FROM events WHERE seq <= ? AND received_at <= ?", current.through, before);
    if (r?.n == null) return;
    // The floor keeps numbering going up even when every event has been deleted.
    db.run("DELETE FROM events WHERE seq <= ?", Number(r.n));
    db.run("UPDATE circle SET floor = ?", Number(r.n));
  }

  private circle(): { closed: boolean; floor: number } {
    const r = one(this.db!, "SELECT closed, floor FROM circle")!;
    return { closed: !!r.closed, floor: Number(r.floor) };
  }

  private last(db: Db): number {
    return Math.max(num(db, "SELECT max(seq) AS n FROM events"), this.circle().floor);
  }

  /** Rebuilt from storage after a restart or hibernation, so neither one resets the limit. */
  private recentPushes(db: Db, now: number): { key: string; at: number }[] {
    const since = now - HOUR;
    if (!this.recent) {
      this.recent = [];
      for (const r of db.rows("SELECT key, received_at FROM events ORDER BY seq DESC")) {
        if (Number(r.received_at) <= since) break;
        this.recent.unshift({ key: String(r.key), at: Number(r.received_at) });
      }
    }
    while (this.recent.length > 0 && this.recent[0]!.at <= since) this.recent.shift();
    return this.recent;
  }

  private flooding(raw: object): boolean {
    const now = this.platform.now();
    const t = this.traffic.get(raw);
    if (!t || now - t.since > 10_000) {
      this.traffic.set(raw, { since: now, count: 1 });
      return false;
    }
    return ++t.count > LIMITS.messagesPerTenSeconds;
  }

  private sendReady(socket: Socket): void {
    const key = socket.state.key!;
    const db = this.db;
    if (!db || this.circle().closed) {
      if (db) return socket.close(CLOSE.closed, "closed");
      return send(socket, { t: "ready", exists: false, standing: "none" });
    }
    const member = one(db, "SELECT approver, welcome FROM members WHERE key = ?", key);
    socket.state = { ...socket.state, member: !!member };
    if (!member) {
      const standing: Standing = one(db, "SELECT 1 AS x FROM joins WHERE key = ?", key) ? "pending" : "none";
      return send(socket, { t: "ready", exists: true, standing });
    }
    send(socket, {
      t: "ready", exists: true, standing: "member", approver: !!member.approver, floor: this.circle().floor, last: this.last(db),
      ...(member.welcome == null ? {} : { welcome: blobText(member.welcome) }),
    });
  }

  private socketsOf(key: string): Socket[] {
    return [...this.platform.sockets()].filter((s) => s.state.key === key);
  }

  private toMembers(m: RelayMessage, except: Socket): void {
    const text = JSON.stringify(m);
    for (const s of this.platform.sockets()) if (s.state.member && s.raw !== except.raw) s.send(text);
  }

  private toApprovers(db: Db, m: RelayMessage): void {
    const keys = new Set([...db.rows("SELECT key FROM members WHERE approver = 1")].map((r) => String(r.key)));
    for (const s of this.platform.sockets()) if (s.state.key && keys.has(s.state.key)) send(s, m);
  }
}

export function newSocketState(circleId: string, host: string, now: number): SocketState {
  return { circleId, host, openedAt: now, nonce: toBase64Url(crypto.getRandomValues(new Uint8Array(32))) };
}

const toMinute = (ms: number) => Math.floor(ms / 60_000) * 60_000;
const withId = (m: { id?: string }) => (m.id === undefined ? {} : { id: m.id });
const readJoin = (r: Row): JoinRequest => ({ key: String(r.key), receivedAt: Number(r.received_at), ciphertext: blobText(r.ciphertext) });
function send(socket: Socket, m: RelayMessage): void { socket.send(JSON.stringify(m)); }
function one(db: Db, sql: string, ...params: SqlValue[]): Row | undefined {
  for (const r of db.rows(sql, ...params)) return r;
  return undefined;
}
const num = (db: Db, sql: string, ...params: SqlValue[]) => Number(one(db, sql, ...params)?.n ?? 0);
