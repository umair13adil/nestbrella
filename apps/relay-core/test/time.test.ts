/** Rules that depend on days passing, with a clock the test controls. */
import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { CircleRelay, LIMITS, newSocketState, SCHEMA, sha256, type ClientMessage, type RelayMessage, type Socket } from "../src/index.ts";
import { openDatabase } from "../../relay-docker/src/storage.ts";
import { newCircleId, newKey, sealed, type Key } from "./device.ts";

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const circleId = newCircleId();
let now = 0;
let sockets: (Socket & { got: RelayMessage[] })[] = [];
let start: () => CircleRelay;
let relay: CircleRelay;

beforeEach(() => {
  now = Date.UTC(2026, 0, 1);
  sockets = [];
  const { db } = openDatabase(":memory:")!;
  let created = false;
  start = () => new CircleRelay({
    open: (create) => ((created ||= create) ? db : undefined),
    sockets: () => sockets, now: () => now, scheduleSweep: () => {}, creation: { open: true },
  });
  relay = start();
});

async function connect(who: Key) {
  const got: RelayMessage[] = [];
  const socket = {
    raw: {}, got, state: newSocketState(circleId, "relay.test", now),
    send: (text: string) => { got.push(JSON.parse(text)); },
    close: () => { sockets = sockets.filter((s) => s !== socket); },
  };
  sockets.push(socket);
  const ask = async (m: ClientMessage) => { await relay.message(socket, JSON.stringify(m)); return got.at(-1)!; };
  relay.connect(socket);
  await ask({ t: "auth", key: who.key, sig: await who.sign("relay.test", circleId, socket.state.nonce!) });
  return { socket, ask };
}
const code = (m: RelayMessage) => (m.t === "error" ? m.code : m.t);
const push = (): ClientMessage => ({ t: "push", epoch: 1, ciphertext: sealed() });

test("deletes events after 30 days, only once a snapshot covers them, and never reuses a number", async () => {
  const { ask } = await connect(await newKey());
  await ask({ t: "create" });
  await ask(push()); await ask(push());
  now += LIMITS.retentionMs + DAY;
  assert.equal(relay.sweep(), true);
  assert.equal((await ask({ t: "pull", after: 0 }) as Extract<RelayMessage, { t: "events" }>).events.length, 2);

  await ask({ t: "put-snapshot", sid: "s", through: 2, part: 0, parts: 1, epoch: 1, ciphertext: sealed() });
  await ask(push());
  relay.sweep();
  const page = await ask({ t: "pull", after: 0 }) as Extract<RelayMessage, { t: "events" }>;
  assert.deepEqual([page.floor, page.events.map((e) => e.relaySeq)], [2, [3]]);

  await ask({ t: "put-snapshot", sid: "s2", through: 3, part: 0, parts: 1, epoch: 1, ciphertext: sealed() });
  now += LIMITS.retentionMs + DAY;
  relay.sweep();
  assert.equal((await ask(push()) as { relaySeq?: number }).relaySeq, 4);
});

test("invites and join requests expire", async () => {
  const lead = await connect(await newKey());
  await lead.ask({ t: "create" });
  await lead.ask({ t: "invite", ticketHash: await sha256("t"), expiresAt: now + 72 * HOUR, uses: 5 });
  const early = await connect(await newKey());
  assert.equal(code(await early.ask({ t: "join", ticket: "t", ciphertext: sealed() })), "ok");
  now += 73 * HOUR;
  const late = await connect(await newKey());
  assert.equal(code(await late.ask({ t: "join", ticket: "t", ciphertext: sealed() })), "invite-invalid");
  now += LIMITS.joinMs;
  assert.deepEqual((await lead.ask({ t: "joins" }) as Extract<RelayMessage, { t: "joins" }>).joins, []);
  assert.equal(code(await lead.ask({ t: "invite", ticketHash: await sha256("x"), expiresAt: now + 31 * DAY, uses: 1 })), "bad-message");
});

test("the push limit survives a restart and lifts after an hour", async () => {
  const { ask } = await connect(await newKey());
  await ask({ t: "create" });
  for (let i = 0; i < LIMITS.pushesPerKeyPerHour; i++) {
    if (i % 50 === 0) now += 11_000;
    await ask(push());
  }
  relay = start();
  assert.equal(code(await ask(push())), "rate-limited");
  now += HOUR + 60_000;
  assert.equal(code(await ask(push())), "ok");
});

test("a flood closes the socket, and strangers cannot crowd out members", async () => {
  const lead = await connect(await newKey());
  await lead.ask({ t: "create" });
  const strangerKey = await newKey();
  const stranger = await connect(strangerKey);
  for (let i = 0; i < LIMITS.messagesPerTenSeconds; i++) await stranger.ask({ t: "pull", after: 0 });
  assert.equal(sockets.includes(stranger.socket), false);
  for (let i = 0; i < LIMITS.strangers + 20; i++) {
    now += 1;
    const socket = { raw: {}, got: [], state: newSocketState(circleId, "relay.test", now), send: () => {}, close: () => { sockets = sockets.filter((s) => s !== socket); } };
    sockets.push(socket);
    relay.connect(socket);
  }
  assert.equal(sockets.length, LIMITS.strangers + 1);
  assert.equal(sockets[0], lead.socket);
});

test("stores nothing beyond keys, counters, times and ciphertext", () => {
  const columns = SCHEMA.flatMap((sql) => sql.slice(sql.indexOf("(") + 1).replace(/PRIMARY KEY \(.*?\)|CHECK \(.*?\)/g, "").split(","))
    .map((c) => c.trim().split(" ")[0]).filter((c) => c && /^[a-z_]+$/.test(c));
  assert.deepEqual([...new Set(columns)].sort(), [
    "approver", "ciphertext", "closed", "epoch", "expires_at", "floor", "hash", "id", "key",
    "part", "parts", "received_at", "seq", "sid", "through", "uses", "welcome",
  ]);
});
