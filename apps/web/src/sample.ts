import type { CircleBody, OpenedEvent, Role, Status } from "@nestbrella/circle";
import { addDays, addMonths } from "@nestbrella/engine";
import type { IsoDate, PersonalVault } from "@nestbrella/vault";
import { pack } from "./content";

/** An invented household. Every name, number and place here is made up. */
export function sampleVault(today: IsoDate): PersonalVault {
  return {
    schema: 1,
    sample: true,
    household: {
      people: [
        { id: "p1", label: "Amina", band: "adult" }, { id: "p2", label: "Yusuf", band: "adult" },
        { id: "p3", label: "Zara", band: "child" }, { id: "p4", label: "Nani", band: "older" },
      ],
      pets: 0, dwelling: "apartment", hazards: ["outage", "water_cut", "heat"],
      targetDays: pack.targetDays, rulePackId: pack.id,
    },
    containers: [
      { id: "b1", label: "Water", markerId: "3f0c9a51d2e84b6786a1f0c2d4e5b601" },
      { id: "b2", label: "Kitchen box", markerId: "3f0c9a51d2e84b6786a1f0c2d4e5b602" },
      { id: "b3", label: "Power box", markerId: "3f0c9a51d2e84b6786a1f0c2d4e5b603" },
      { id: "b4", label: "Medicines", markerId: "3f0c9a51d2e84b6786a1f0c2d4e5b604", locked: true },
    ],
    inventory: [
      { id: "i1", need: "water", name: "Drinking water can", qty: 2, each: 9.5, unit: "L", expires: addMonths(today, 4), refill: true, containerId: "b1", enteredBy: "manual" },
      { id: "i2", need: "food", name: "Rice and lentils, 1 kg", qty: 4, each: 3500, unit: "kcal", expires: addMonths(today, 8), containerId: "b2", enteredBy: "manual" },
      { id: "i3", need: "food", name: "Tinned beans, 400 g", qty: 10, each: 340, unit: "kcal", expires: addDays(today, 26), containerId: "b2", barcode: "2000000000015", enteredBy: "scan" },
      { id: "i4", need: "food", name: "Oats, 1 kg", qty: 1, each: 3700, unit: "kcal", expires: addMonths(today, 5), containerId: "b2", enteredBy: "manual" },
      { id: "i5", need: "power", name: "Power bank, 10,000 mAh", qty: 2, each: 22.5, unit: "Wh", containerId: "b3", enteredBy: "manual" },
      { id: "i6", need: "comms", name: "Torch", qty: 1, each: 1, unit: "count", light: true, containerId: "b3", enteredBy: "manual" },
    ],
    contacts: [
      { id: "c1", name: "Sana", phone: "555 0142", outOfArea: true },
      { id: "c2", name: "Bilal, building lead", phone: "555 0117", outOfArea: false },
    ],
    rallyPoints: [{ id: "r1", label: "The front gate", directions: "Left out of the lobby, by the big tree" }],
    shutoffs: [{ kind: "water", where: "Behind the bathroom door" }],
    emergencyNumber: "555 0100",
    taskLog: [],
    knownBarcodes: {},
  };
}

export const ME = { device: "d12", household: "h12" };
/** Where the sample household is standing in "Look around". An arbitrary point in the sea. */
export const HERE = { lat: 0, lon: 0 };
const M = 1 / 111_320;
const at = (north: number, east: number) => ({ by: "point" as const, lat: north * M, lon: east * M, accuracyM: 15 });

export const samplePlaces = [
  { label: "My front door", place: at(0, 0) },
  { label: "Gate 2", place: at(118, 20) },
];

const FIRST_LAMPORT_AFTER_SAMPLE = 1000;

/** The sample circle starts again after this long, so it always looks recent. */
export const SAMPLE_LASTS_MS = 2 * 3_600_000;

/** Every sample event, timed relative to `now`. The same `now` always gives the same events. */
export function sampleEvents(now: number, role: Role): OpenedEvent[] {
  const min = (n: number) => now - n * 60_000;
  const events: OpenedEvent[] = [];
  const seq: Record<string, number> = {};
  const add = (n: number, body: CircleBody, sealed = false) => {
    const author = `d${n}`;
    seq[author] = (seq[author] ?? 0) + 1;
    events.push({ v: 1, circleId: "sample", author, seq: seq[author]!, lamport: events.length + 1, prev: "", sig: "", body, ...(sealed ? { sealed } : {}) });
  };
  const status = (n: number, s: Status, minutes: number, extra: object = {}, sealed = false) =>
    add(n, { t: "status", status: s, at: min(minutes), ...extra }, sealed);

  add(1, { t: "member", op: "add", deviceId: "d1", householdId: "h1", role: "lead" });
  for (let n = 2; n <= 14; n++) {
    add(1, { t: "member", op: "add", deviceId: `d${n}`, householdId: `h${n}`, role: n === 12 ? role : n === 5 ? "responder" : "member" });
  }
  for (let n = 1; n <= 14; n++) {
    add(n, { t: "profile", displayName: n === 1 ? "Bilal" : n === 12 ? "Amina" : `Flat ${n}`, unitLabel: `Flat ${n}` });
  }
  for (const [n, m] of [[1, 50], [3, 42], [5, 38], [6, 35], [8, 31], [10, 28], [11, 20], [13, 15], [12, 10]] as const) status(n, "OK", m);
  const until = now + 3 * 3_600_000;
  status(4, "NEED_WATER", 25, { note: "Two of us, on the 3rd floor" });
  status(4, "NEED_WATER", 25, { note: "Two of us, on the 3rd floor", place: at(10, -60), placeExpiresAt: until }, true);
  status(9, "NEED_WATER", 55);
  status(7, "NEED_POWER", 40, { note: "Need to charge one phone" });
  status(2, "NEED_MEDICAL", 12, { note: "Please bring the first aid kit", place: at(-30, 45), placeExpiresAt: until }, true);
  add(5, { t: "claim", requestId: `h9:${min(55)}`, active: true });
  add(1, { t: "broadcast", broadcastId: "s1", severity: "act", text: "Water tanker at Gate 2, 5 pm", source: "seen_by_lead", at: min(18), expiresAt: until });
  add(12, { t: "offer", offerId: "o1", kind: "charging", note: "Can charge phones", active: true });
  add(5, { t: "offer", offerId: "o2", kind: "first_aid", active: true, note: "First aid course last year" });
  add(11, { t: "offer", offerId: "o3", kind: "water", active: true, note: "Shared tap in the yard", place: at(120, 0) });
  add(8, { t: "offer", offerId: "o4", kind: "electrical_solar", active: true });
  add(1, { t: "rally", rallyId: "y1", label: "Playground", active: true, place: at(40, 70) });
  return events;
}

/** Continues this device's sequence after the sample events. */
export function nextEvent(sample: OpenedEvent[], own: OpenedEvent[], author: string, body: CircleBody, sealed: boolean): OpenedEvent {
  const mine = [...sample, ...own].filter((e) => e.author === author);
  return {
    v: 1, circleId: "sample", author, body, prev: "", sig: "", ...(sealed ? { sealed } : {}),
    seq: Math.max(100, ...mine.map((e) => e.seq)) + 1,
    lamport: Math.max(FIRST_LAMPORT_AFTER_SAMPLE, ...own.map((e) => e.lamport)) + 1,
  };
}
