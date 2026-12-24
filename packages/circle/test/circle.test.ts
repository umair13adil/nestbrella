import { describe, expect, it } from "vitest";
import { buildCircle, countStatuses, readableBy, readStatusSms, statusSms, type CircleBody, type OpenedEvent } from "../src";

const H = 3_600_000;
const now = 1_800_000_000_000;

function log() {
  const seqs: Record<string, number> = {};
  const events: OpenedEvent[] = [];
  const add = (author: string, body: CircleBody, sealed = false) => {
    seqs[author] = (seqs[author] ?? 0) + 1;
    events.push({ v: 1, circleId: "c", author, seq: seqs[author]!, lamport: events.length + 1, prev: "", sig: "", body, sealed });
  };
  add("lead", { t: "member", op: "add", deviceId: "lead", householdId: "h1", role: "lead" });
  add("lead", { t: "member", op: "add", deviceId: "amy", householdId: "h2", role: "member" });
  add("lead", { t: "member", op: "add", deviceId: "ben", householdId: "h3", role: "responder" });
  return { events, add };
}
const notice = (id: string, extra: Partial<Extract<CircleBody, { t: "broadcast" }>> = {}): CircleBody =>
  ({ t: "broadcast", broadcastId: id, severity: "info", text: id, source: "official", at: now, expiresAt: now + H, ...extra });

describe("circle", () => {
  it("gives the same result in any order and with repeats", () => {
    const { events, add } = log();
    add("amy", { t: "status", status: "OK", at: now - 2 * H });
    add("amy", { t: "status", status: "NEED_WATER", at: now - H });
    add("ben", { t: "claim", requestId: `h2:${now - H}`, active: true });
    const a = buildCircle(events, now);
    expect(buildCircle([...events, ...events].reverse(), now)).toEqual(a);
    expect(a.requests).toMatchObject([{ householdId: "h2", helpers: ["h3"] }]);
  });
  it("ignores notices from people who are not leads", () => {
    const { events, add } = log();
    add("amy", notice("fake"));
    add("stranger", { t: "status", status: "OK", at: now });
    const s = buildCircle(events, now);
    expect(s.broadcasts).toEqual([]);
    expect(s.households).toHaveLength(3);
  });
  it("does not let a member promote themselves or a removed device return", () => {
    const { events, add } = log();
    add("amy", { t: "member", op: "role", deviceId: "amy", householdId: "h2", role: "lead" });
    add("lead", { t: "member", op: "remove", deviceId: "ben", householdId: "h3" });
    add("ben", { t: "status", status: "OK", at: now });
    const s = buildCircle(events, now);
    expect(s.roles.get("amy")!.role).toBe("member");
    expect(s.roles.has("ben")).toBe(false);
    expect(s.households.map((h) => h.householdId)).toEqual(["h1", "h2"]);
  });
  it("drops expired notices, caps their life at 72 hours, and replaces corrections", () => {
    const { events, add } = log();
    add("lead", notice("old", { at: now - 80 * H, expiresAt: now + H }));
    add("lead", notice("wrong"));
    add("lead", notice("right", { replaces: "wrong" }));
    expect(buildCircle(events, now).broadcasts.map((b) => b.broadcastId)).toEqual(["right"]);
  });
  it("lets an OK go stale but never a need", () => {
    const { events, add } = log();
    add("amy", { t: "status", status: "OK", at: now - 13 * H });
    add("ben", { t: "status", status: "NEED_POWER", at: now - 50 * H });
    const counts = countStatuses(buildCircle(events, now).households);
    expect(counts).toMatchObject({ NOT_CONFIRMED: 1, NEED_POWER: 1, NO_REPLY: 1 });
  });
  it("hides an expired place and keeps the request", () => {
    const { events, add } = log();
    add("amy", { t: "status", status: "NEED_WATER", at: now - 13 * H, place: { by: "point", lat: 1, lon: 1, accuracyM: 10 }, placeExpiresAt: now - H }, true);
    const [r] = buildCircle(events, now).requests;
    expect(r).toBeDefined();
    expect(r!.place).toBeUndefined();
  });
  it("keeps sealed medical requests from ordinary members", () => {
    const { events, add } = log();
    add("lead", { t: "status", status: "NEED_MEDICAL", at: now }, true);
    const seen = (device: string, role: "member" | "responder") => buildCircle(readableBy(events, device, role), now).requests.length;
    expect(seen("amy", "member")).toBe(0);
    expect(seen("ben", "responder")).toBe(1);
  });
  it("ignores more than ten status changes an hour", () => {
    const { events, add } = log();
    for (let i = 0; i < 10; i++) add("amy", { t: "status", status: "OK", at: now - 1000 + i });
    add("amy", { t: "status", status: "NEED_WATER", at: now });
    expect(buildCircle(events, now).requests).toEqual([]);
  });
  it("round-trips the SMS fallback", () => {
    const text = statusSms("Flat 12", "NEED_WATER", 2, "14:30");
    expect(text).toBe("PREP FLAT12 NEED WATER 2P 14:30");
    expect(readStatusSms(text)).toEqual({ unit: "FLAT12", status: "NEED_WATER", people: 2, time: "14:30" });
    expect(readStatusSms("hello")).toBeUndefined();
  });
});
