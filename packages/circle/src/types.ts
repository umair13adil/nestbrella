/**
 * What neighbours can see. Every value here was typed or chosen for sharing.
 * This package must never import packages/vault or packages/engine.
 */
export type Id = string;
export type Role = "lead" | "responder" | "member";
export type Status = "OK" | "NEED_WATER" | "NEED_POWER" | "NEED_MEDICAL" | "CAN_HELP";

/** Always typed or tapped by the person sharing it. The app never tracks anyone. */
export type Place =
  | { by: "marker"; markerId: Id }
  | { by: "point"; lat: number; lon: number; accuracyM: number };

export type OfferKind =
  | "first_aid" | "nurse" | "electrical_solar" | "mechanic"
  | "charging" | "water" | "fridge" | "transport" | "other";
export type Severity = "info" | "act" | "urgent";
export type BroadcastSource = "official" | "seen_by_lead" | "unconfirmed";

export type CircleBody =
  | { t: "profile"; displayName: string; unitLabel?: string }
  | { t: "offer"; offerId: Id; active: boolean; kind: OfferKind; note?: string; place?: Place }
  | { t: "status"; status: Status; at: number; note?: string; place?: Place; placeExpiresAt?: number }
  | { t: "broadcast"; broadcastId: Id; severity: Severity; text: string; source: BroadcastSource;
      sourceUrl?: string; at: number; expiresAt: number; replaces?: Id }
  | { t: "rally"; rallyId: Id; label: string; active: boolean; place?: Place }
  | { t: "claim"; requestId: Id; active: boolean }
  | { t: "member"; op: "add" | "remove" | "role"; deviceId: Id; householdId: Id; role?: Role };

export interface CircleEvent {
  v: 1;
  circleId: Id;
  /** Device id of the author. */
  author: Id;
  /** Per author, no gaps. */
  seq: number;
  /** Merge order. Ties are broken by author id. */
  lamport: number;
  /** Hash of this author's previous event. Empty in the mocked build. */
  prev: string;
  body: CircleBody;
  /** Ed25519 signature. Empty in the mocked build. */
  sig: string;
}

/** An event after decryption. `sealed` marks one that only leads and responders could open. */
export interface OpenedEvent extends CircleEvent { sealed?: boolean }

export const LIMITS = {
  noteChars: 140,
  broadcastChars: 200,
  statusPerHour: 10,
  okFreshMs: 12 * 3_600_000,
  placeMs: 12 * 3_600_000,
  broadcastDefaultMs: 12 * 3_600_000,
  broadcastMaxMs: 72 * 3_600_000,
} as const;
