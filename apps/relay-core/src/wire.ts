/**
 * The messages between a device and a relay. docs/relay-protocol.md explains the flow.
 * Nothing here may carry a name, a role or a status: only keys, counters, times and padded ciphertext.
 */
import { PADDED_SIZES, type RelayEnvelope } from "../../../packages/protocol/src/index.ts";

export type { RelayEnvelope };

export type ClientMessage = { id?: string } & (
  | { t: "auth"; key: string; sig: string }
  | { t: "create"; token?: string }
  | { t: "join"; ticket: string; ciphertext: string }
  | { t: "push"; epoch: number; ciphertext: string }
  | { t: "pull"; after: number }
  | { t: "welcomed" }
  | { t: "remove"; key: string }
  // The rest are for approver keys only.
  | { t: "approve"; key: string; approver: boolean; welcome?: string }
  | { t: "reject"; key: string }
  | { t: "joins" }
  | { t: "invite"; ticketHash: string; expiresAt: number; uses: number }
  | { t: "revoke-invite"; ticketHash: string }
  | { t: "put-snapshot"; sid: string; through: number; part: number; parts: number; epoch: number; ciphertext: string }
  | { t: "close" }
  | { t: "get-snapshot" }
);

export interface JoinRequest { key: string; receivedAt: number; ciphertext: string }

export type Standing = "none" | "pending" | "member";

export type RelayMessage =
  | { t: "challenge"; v: 1; nonce: string }
  | { t: "ready"; exists: boolean; standing: Standing; approver?: boolean; floor?: number; last?: number; welcome?: string }
  | { t: "ok"; id?: string; relaySeq?: number; receivedAt?: number }
  | { t: "event"; event: RelayEnvelope }
  | { t: "events"; id?: string; events: RelayEnvelope[]; floor: number; more: boolean }
  | { t: "join"; join: JoinRequest }
  | { t: "joins"; id?: string; joins: JoinRequest[] }
  | { t: "join-done"; key: string }
  | { t: "snapshot"; id?: string; through: number; part: number; parts: number; epoch: number; ciphertext: string }
  | { t: "error"; id?: string; code: ErrorCode };

export type ErrorCode =
  | "bad-message" | "bad-auth" | "not-authenticated" | "not-allowed"
  | "no-circle" | "circle-exists" | "circle-closed" | "creation-closed"
  | "invite-invalid" | "too-many-joins" | "too-many-members" | "last-approver"
  | "rate-limited" | "circle-full" | "snapshot-restart" | "snapshot-stale" | "no-snapshot";

/** Close codes. Clients should not reconnect on their own after 4001, 4003 or 4004. */
export const CLOSE = { badAuth: 4001, busy: 4002, removed: 4003, closed: 4004, flood: 4008, tooBig: 1009 } as const;

export const CIRCLE_ID = /^[A-Za-z0-9_-]{22,64}$/;
/** 32 bytes as unpadded base64url: public keys and SHA-256 hashes. */
const B64U_32 = /^[A-Za-z0-9_-]{42}[AEIMQUYcgkosw048]$/;
const B64U_64 = /^[A-Za-z0-9_-]{85}[AQgw]$/;
const B64 = /^[A-Za-z0-9+/]+={0,2}$/;

export function toBase64(bytes: Uint8Array): string {
  let s = "";
  for (let i = 0; i < bytes.length; i += 8192) s += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(s);
}
export function fromBase64(text: string): Uint8Array<ArrayBuffer> {
  return Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
}
export function toBase64Url(bytes: Uint8Array): string {
  return toBase64(bytes).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}
export function fromBase64Url(text: string): Uint8Array<ArrayBuffer> {
  return fromBase64(text.replaceAll("-", "+").replaceAll("_", "/"));
}

/** Returns the bytes only if they have exactly one of the padded sizes. */
export function readCiphertext(text: string): Uint8Array<ArrayBuffer> | undefined {
  if (!B64.test(text) || text.length % 4 !== 0) return undefined;
  const bytes = fromBase64(text);
  return (PADDED_SIZES as readonly number[]).includes(bytes.length) ? bytes : undefined;
}

/**
 * What a device signs to prove it holds its key. The host is included so that one relay
 * cannot pass another relay's challenge on and connect as the device.
 */
export function authText(host: string, circleId: string, nonce: string): Uint8Array<ArrayBuffer> {
  return new TextEncoder().encode(`nestbrella-relay-v1\n${host}\n${circleId}\n${nonce}`);
}

export async function sha256(text: string): Promise<string> {
  return toBase64Url(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text))));
}

const str = (max: number) => (v: unknown) => typeof v === "string" && v.length > 0 && v.length <= max;
const re = (r: RegExp) => (v: unknown) => typeof v === "string" && r.test(v);
const count = (v: unknown) => Number.isSafeInteger(v) && (v as number) >= 0;
const bool = (v: unknown) => typeof v === "boolean";
const optional = (check: (v: unknown) => boolean) => (v: unknown) => v === undefined || check(v);
const key = re(B64U_32);
const blob = str(22_000);

const SHAPES: Record<ClientMessage["t"], Record<string, (v: unknown) => boolean>> = {
  auth: { key, sig: re(B64U_64) },
  create: { token: optional(str(200)) },
  join: { ticket: str(100), ciphertext: blob },
  push: { epoch: count, ciphertext: blob },
  pull: { after: count },
  welcomed: {},
  remove: { key },
  approve: { key, approver: bool, welcome: optional(blob) },
  reject: { key },
  joins: {},
  invite: { ticketHash: key, expiresAt: count, uses: count },
  "revoke-invite": { ticketHash: key },
  "put-snapshot": { sid: str(64), through: count, part: count, parts: count, epoch: count, ciphertext: blob },
  close: {},
  "get-snapshot": {},
};

/** Unknown fields are refused, so a client bug cannot put readable data in front of the relay unnoticed. */
export function parseClientMessage(raw: string): ClientMessage | undefined {
  let m: unknown;
  try { m = JSON.parse(raw); } catch { return undefined; }
  if (typeof m !== "object" || m === null || Array.isArray(m)) return undefined;
  const { t, id, ...rest } = m as Record<string, unknown>;
  if (typeof t !== "string" || !Object.hasOwn(SHAPES, t) || !optional(str(64))(id)) return undefined;
  const shape = SHAPES[t as ClientMessage["t"]];
  if (Object.keys(rest).some((k) => !Object.hasOwn(shape, k))) return undefined;
  return Object.entries(shape).every(([k, check]) => check(rest[k])) ? (m as ClientMessage) : undefined;
}
