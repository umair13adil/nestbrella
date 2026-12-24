/**
 * The only bridge from the private vault to the circle.
 * Everything that leaves a device is built here, previewed, and confirmed by the user.
 */
import {
  LIMITS, type BroadcastSource, type CircleBody, type OfferKind, type Place, type Role, type Severity, type Status,
} from "@nestbrella/circle";
import { coverFor, type RulePack } from "@nestbrella/engine";
import type { Household, InventoryItem, IsoDate, Need } from "@nestbrella/vault";

/** Under 1 day, 1 to 3, 3 to 7, 7 or more. The only thing the circle may ever learn about supplies. */
export type Band = 0 | 1 | 2 | 3;

export function toBand(h: Household, items: InventoryItem[], need: Need, pack: RulePack, today: IsoDate): Band {
  const days = coverFor(h, items, need, pack, today)?.days ?? 0;
  return days < 1 ? 0 : days < 3 ? 1 : days < 7 ? 2 : 3;
}

export interface ShareDraft {
  body: CircleBody;
  /** "responders" means the event is sealed to leads and responders. */
  audience: "circle" | "responders";
  /** Every value that will leave the device, in the order it is sent. */
  preview: string[];
  confirmedAt?: number;
}

const FIELDS: Record<CircleBody["t"], readonly string[]> = {
  profile: ["t", "displayName", "unitLabel"],
  offer: ["t", "offerId", "active", "kind", "note", "place"],
  status: ["t", "status", "at", "note", "place", "placeExpiresAt"],
  broadcast: ["t", "broadcastId", "severity", "text", "source", "sourceUrl", "at", "expiresAt", "replaces"],
  rally: ["t", "rallyId", "label", "active", "place"],
  claim: ["t", "requestId", "active"],
  member: ["t", "op", "deviceId", "householdId", "role"],
};

export class ShareError extends Error {}

const clean = (text: string | undefined, max: number) => text?.trim().slice(0, max) || undefined;

function draft(body: CircleBody, audience: ShareDraft["audience"]): ShareDraft {
  const kept = Object.fromEntries(Object.entries(body).filter(([, v]) => v !== undefined)) as unknown as CircleBody;
  return { body: kept, audience, preview: previewOf(kept) };
}

function previewOf(body: CircleBody): string[] {
  return Object.entries(body).filter(([k]) => k !== "t")
    .map(([k, v]) => `${k}: ${typeof v === "object" ? JSON.stringify(v) : String(v)}`);
}

export const profileDraft = (displayName: string, unitLabel?: string) =>
  draft({ t: "profile", displayName: clean(displayName, 40) ?? "Unnamed home", unitLabel: clean(unitLabel, 20) }, "circle");

export const offerDraft = (offerId: string, kind: OfferKind, note?: string, active = true) =>
  draft({ t: "offer", offerId, kind, active, note: clean(note, LIMITS.noteChars) }, "circle");

export const claimDraft = (requestId: string, active: boolean) =>
  draft({ t: "claim", requestId, active }, "circle");

export const memberDraft = (op: "add" | "remove", deviceId: string, householdId: string, role?: Role) =>
  draft({ t: "member", op, deviceId, householdId, role }, "circle");

export function broadcastDraft(
  broadcastId: string,
  n: { severity: Severity; text: string; source: BroadcastSource; at: number; lastsMs?: number },
): ShareDraft {
  const text = clean(n.text, LIMITS.broadcastChars);
  if (!text) throw new ShareError("empty-notice");
  const expiresAt = n.at + Math.min(n.lastsMs ?? LIMITS.broadcastDefaultMs, LIMITS.broadcastMaxMs);
  return draft({ t: "broadcast", broadcastId, severity: n.severity, text, source: n.source, at: n.at, expiresAt }, "circle");
}

/**
 * A medical request goes only to leads and responders. A place on any other request is
 * sent as a second, sealed copy, so the whole circle sees the need but not where.
 */
export function statusDrafts(status: Status, at: number, extra: { note?: string; place?: Place } = {}): ShareDraft[] {
  const base = { t: "status" as const, status, at, note: clean(extra.note, LIMITS.noteChars) };
  const withPlace = { ...base, place: extra.place, placeExpiresAt: at + LIMITS.placeMs };
  if (status === "NEED_MEDICAL") return [draft(extra.place ? withPlace : base, "responders")];
  const isNeed = status === "NEED_WATER" || status === "NEED_POWER";
  return extra.place && isNeed ? [draft(base, "circle"), draft(withPlace, "responders")] : [draft(base, "circle")];
}

export const confirm = (d: ShareDraft, at: number): ShareDraft => ({ ...d, confirmedAt: at });

/** Last check before anything is sent. Throws rather than sending something unexpected. */
export function release(d: ShareDraft): { body: CircleBody; sealed: boolean } {
  if (d.confirmedAt === undefined) throw new ShareError("not-confirmed");
  const extra = Object.keys(d.body).filter((k) => !FIELDS[d.body.t]?.includes(k));
  if (extra.length) throw new ShareError(`unexpected-field: ${extra.join(", ")}`);
  if (d.preview.join("\n") !== previewOf(d.body).join("\n")) throw new ShareError("preview-does-not-match");
  if (d.audience === "circle" && d.body.t === "status" && (d.body.status === "NEED_MEDICAL" || d.body.place)) {
    throw new ShareError("must-be-sealed");
  }
  return { body: d.body, sealed: d.audience === "responders" };
}
