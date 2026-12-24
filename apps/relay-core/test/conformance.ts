/** What every relay must do, over a real connection. Both relays run this same list. */
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { CLOSE, LIMITS, sha256, type ClientMessage } from "../src/index.ts";
import { connect, Device, hangUp, newCircleId, newKey, sealed } from "./device.ts";

export const TEST_TOKEN = "conformance-token";

export function conformance(base: () => string): void {
  after(hangUp);

  async function newCircle() {
    const circleId = newCircleId();
    const leadKey = await newKey();
    const { device: lead, ready } = await connect(base(), circleId, leadKey);
    assert.equal(ready.exists, false);
    await lead.ask({ t: "create", token: TEST_TOKEN });
    assert.equal((await lead.next("ready")).approver, true);
    return { circleId, lead, leadKey };
  }
  async function addMember(circleId: string, lead: Device) {
    const key = await newKey();
    await lead.ask({ t: "approve", key: key.key, approver: false });
    return { key, ...(await connect(base(), circleId, key)) };
  }

  test("answers health checks and keep-alive pings, and nothing else", async () => {
    assert.equal((await fetch(new URL("/health", base()))).status, 200);
    assert.equal((await fetch(new URL("/v1/circles", base()))).status, 404);
    const { lead } = await newCircle();
    lead.ws.send("ping");
    await lead.next("ok", "pong");
  });

  test("needs the operator's token to create a circle", async () => {
    const { device } = await connect(base(), newCircleId(), await newKey());
    await assert.rejects(device.ask({ t: "create" }), /creation-closed/);
    await assert.rejects(device.ask({ t: "create", token: "wrong" }), /creation-closed/);
    await assert.rejects(device.ask({ t: "pull", after: 0 }), /no-circle/);
  });

  test("refuses a signature made for another relay, circle or key", async () => {
    const { circleId, leadKey } = await newCircle();
    const other = await newKey();
    const url = new URL(`/v1/circles/${circleId}/ws`, base());
    const forgeries = [
      (nonce: string) => leadKey.sign("evil.example", circleId, nonce),
      (nonce: string) => leadKey.sign(url.host, newCircleId(), nonce),
      (nonce: string) => leadKey.sign(url.host, circleId, nonce.slice(1)),
      (nonce: string) => other.sign(url.host, circleId, nonce),
    ];
    for (const forge of forgeries) {
      const device = new Device(url.href.replace(/^http/, "ws"));
      const { nonce } = await device.next("challenge");
      device.send({ t: "auth", key: leadKey.key, sig: await forge(nonce) });
      assert.equal((await device.whenClosed()).code, CLOSE.badAuth);
    }
  });

  test("gives nothing to a device that has not signed in or is not a member", async () => {
    const { circleId, lead } = await newCircle();
    await lead.ask({ t: "push", epoch: 1, ciphertext: sealed() });
    const silent = new Device(new URL(`/v1/circles/${circleId}/ws`, base()).href.replace(/^http/, "ws"));
    await silent.next("challenge");
    await assert.rejects(silent.ask({ t: "pull", after: 0 }), /not-authenticated/);
    const { device, ready } = await connect(base(), circleId, await newKey());
    assert.deepEqual(ready, { t: "ready", exists: true, standing: "none" });
    const attempts: ClientMessage[] = [
      { t: "pull", after: 0 }, { t: "push", epoch: 1, ciphertext: sealed() }, { t: "get-snapshot" }, { t: "joins" }, { t: "close" },
    ];
    for (const m of attempts) await assert.rejects(device.ask(m), /not-allowed/);
    await lead.ask({ t: "push", epoch: 1, ciphertext: sealed() });
    assert.equal(device.has("event") || silent.has("event"), false);
  });

  test("admits a neighbour: invite, sealed request, approval, welcome", async () => {
    const { circleId, lead } = await newCircle();
    const ticket = "ticket-from-the-invite-link";
    await lead.ask({ t: "invite", ticketHash: await sha256(ticket), expiresAt: Date.now() + 60_000, uses: 1 });
    const key = await newKey();
    const { device } = await connect(base(), circleId, key);
    await assert.rejects(device.ask({ t: "join", ticket: "guess", ciphertext: sealed() }), /invite-invalid/);
    const request = sealed();
    await device.ask({ t: "join", ticket, ciphertext: request });
    assert.equal((await device.next("ready")).standing, "pending");
    assert.equal((await lead.next("join")).join.ciphertext, request);
    await device.ask({ t: "join", ticket, ciphertext: request }); // asking again does not use the invite twice

    const second = await connect(base(), circleId, await newKey());
    await assert.rejects(second.device.ask({ t: "join", ticket, ciphertext: sealed() }), /invite-invalid/);

    const { joins } = await lead.ask({ t: "joins" }, "joins");
    assert.deepEqual(joins.map((j) => j.key), [key.key]);
    const welcome = sealed();
    await lead.ask({ t: "approve", key: key.key, approver: false, welcome });
    const ready = await device.next("ready");
    assert.equal(ready.standing, "member");
    assert.equal(ready.welcome, welcome);
    await device.ask({ t: "welcomed" });
    assert.equal((await connect(base(), circleId, key)).ready.welcome, undefined);
    assert.equal((await lead.ask({ t: "joins" }, "joins")).joins.length, 0);
  });

  test("a rejected device is disconnected and stays out", async () => {
    const { circleId, lead } = await newCircle();
    await lead.ask({ t: "invite", ticketHash: await sha256("poster"), expiresAt: Date.now() + 60_000, uses: 5 });
    const key = await newKey();
    const { device } = await connect(base(), circleId, key);
    await device.ask({ t: "join", ticket: "poster", ciphertext: sealed() });
    await lead.ask({ t: "reject", key: key.key });
    assert.equal((await device.whenClosed()).code, CLOSE.removed);
    await lead.ask({ t: "revoke-invite", ticketHash: await sha256("poster") });
    const again = await connect(base(), circleId, key);
    assert.equal(again.ready.standing, "none");
    await assert.rejects(again.device.ask({ t: "join", ticket: "poster", ciphertext: sealed() }), /invite-invalid/);
  });

  test("delivers events live and later, unchanged and in order", async () => {
    const { circleId, lead, leadKey } = await newCircle();
    const member = await addMember(circleId, lead);
    const sent = [sealed(1024), sealed(4096), sealed(16384)];
    for (const [i, ciphertext] of sent.entries()) {
      assert.equal((await lead.ask({ t: "push", epoch: 3, ciphertext })).relaySeq, i + 1);
    }
    const { event } = await member.device.next("event");
    assert.deepEqual(event, { circleId, epoch: 3, relaySeq: 1, receivedAt: event.receivedAt, relayAuthKey: leadKey.key, ciphertext: sent[0] });
    assert.equal(event.receivedAt % 60_000, 0);
    assert.equal(lead.has("event"), false);

    const { device, ready } = await connect(base(), circleId, member.key);
    assert.equal(ready.last, 3);
    const page = await device.ask({ t: "pull", after: 1 }, "events");
    assert.deepEqual(page.events.map((e) => e.ciphertext), sent.slice(1));
    assert.deepEqual([page.floor, page.more], [0, false]);
  });

  test("refuses anything that is not padded ciphertext", async () => {
    const { lead } = await newCircle();
    for (const bad of [sealed(1023), "hello", JSON.stringify({ status: "NEED_WATER" })]) {
      await assert.rejects(lead.ask({ t: "push", epoch: 1, ciphertext: bad }), /bad-message/);
    }
    lead.send({ t: "push", epoch: 1, ciphertext: sealed(), name: "Dana" } as ClientMessage);
    assert.equal((await lead.next("error")).code, "bad-message");
    lead.ws.send("x".repeat(LIMITS.messageChars + 1));
    assert.equal((await lead.whenClosed()).code, CLOSE.tooBig);
  });

  test("members cannot admit or remove others, and removal is immediate", async () => {
    const { circleId, lead, leadKey } = await newCircle();
    const member = await addMember(circleId, lead);
    const target = (await newKey()).key;
    await assert.rejects(member.device.ask({ t: "approve", key: target, approver: true }), /not-allowed/);
    await assert.rejects(member.device.ask({ t: "remove", key: leadKey.key }), /not-allowed/);
    await assert.rejects(lead.ask({ t: "remove", key: leadKey.key }), /last-approver/);
    await assert.rejects(lead.ask({ t: "approve", key: leadKey.key, approver: false }), /last-approver/);
    await lead.ask({ t: "remove", key: member.key.key });
    assert.equal((await member.device.whenClosed()).code, CLOSE.removed);
    assert.equal((await connect(base(), circleId, member.key)).ready.standing, "none");
  });

  test("a member can leave", async () => {
    const { circleId, lead } = await newCircle();
    const member = await addMember(circleId, lead);
    member.device.send({ t: "remove", key: member.key.key });
    assert.equal((await member.device.whenClosed()).code, CLOSE.removed);
  });

  test("keeps the newest complete snapshot", async () => {
    const { circleId, lead } = await newCircle();
    const member = await addMember(circleId, lead);
    for (let i = 0; i < 2; i++) await lead.ask({ t: "push", epoch: 1, ciphertext: sealed() });
    const parts = [sealed(16384), sealed(1024)];
    const put = (sid: string, through: number, part: number) =>
      lead.ask({ t: "put-snapshot", sid, through, part, parts: 2, epoch: 1, ciphertext: parts[part]! });
    await assert.rejects(put("a", 3, 0), /bad-message/); // claims events the relay has never seen
    await put("a", 2, 0);
    await assert.rejects(member.device.ask({ t: "get-snapshot" }, "snapshot"), /no-snapshot/);
    await put("a", 2, 1);
    await assert.rejects(put("b", 1, 0), /snapshot-stale/);
    await assert.rejects(put("c", 2, 1), /snapshot-restart/);
    member.device.send({ t: "get-snapshot" });
    const got = [await member.device.next("snapshot"), await member.device.next("snapshot")];
    assert.deepEqual(got.map((s) => s.ciphertext), parts);
    await assert.rejects(member.device.ask({ t: "put-snapshot", sid: "d", through: 2, part: 0, parts: 1, epoch: 1, ciphertext: sealed() }), /not-allowed/);
  });

  test("closing a circle deletes it for good", async () => {
    const { circleId, lead } = await newCircle();
    const member = await addMember(circleId, lead);
    lead.send({ t: "close" });
    assert.equal((await member.device.whenClosed()).code, CLOSE.closed);
    await lead.whenClosed();
    const url = new URL(`/v1/circles/${circleId}/ws`, base());
    const back = new Device(url.href.replace(/^http/, "ws"));
    const { nonce } = await back.next("challenge");
    back.send({ t: "auth", key: member.key.key, sig: await member.key.sign(url.host, circleId, nonce) });
    assert.equal((await back.whenClosed()).code, CLOSE.closed);
  });

  test("limits how fast one device can push", async () => {
    const { lead } = await newCircle();
    let refused = "";
    for (let i = 0; i <= LIMITS.pushesPerKeyPerHour && !refused; i++) {
      // Below the ten-second flood limit, which would close the socket first.
      if (i === LIMITS.messagesPerTenSeconds - 10) await new Promise((r) => setTimeout(r, 10_100));
      await lead.ask({ t: "push", epoch: 1, ciphertext: sealed() }).catch((e: Error) => { refused = e.message; });
    }
    assert.equal(refused, "rate-limited");
  });
}
