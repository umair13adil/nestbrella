import { LIMITS, type CircleBody, type Id, type OpenedEvent, type Place, type Role, type Status } from "./types";

type Body<T extends CircleBody["t"]> = Extract<CircleBody, { t: T }>;

export interface HouseholdView {
  householdId: Id;
  displayName: string;
  unitLabel?: string;
  /** "NOT_CONFIRMED" is an OK older than 12 hours, "NO_REPLY" is no status at all. */
  shown: Status | "NOT_CONFIRMED" | "NO_REPLY";
  at?: number;
  note?: string;
  place?: Place;
}
export interface HelpRequest {
  requestId: Id;
  householdId: Id;
  who: string;
  status: "NEED_WATER" | "NEED_POWER" | "NEED_MEDICAL";
  at: number;
  note?: string;
  place?: Place;
  placeExpiresAt?: number;
  /** Household ids of the people who said they are on it. */
  helpers: Id[];
}
export interface CircleState {
  roles: Map<Id, { householdId: Id; role: Role }>;
  households: HouseholdView[];
  requests: HelpRequest[];
  broadcasts: (Body<"broadcast"> & { from: string })[];
  offers: (Body<"offer"> & { householdId: Id; who: string })[];
  rallies: Body<"rally">[];
}

const byOrder = (a: OpenedEvent, b: OpenedEvent) =>
  a.lamport - b.lamport || (a.author < b.author ? -1 : a.author > b.author ? 1 : a.seq - b.seq);

/** Sealed events are readable by leads, responders and their own author. */
export function readableBy(events: OpenedEvent[], device: Id, role: Role): OpenedEvent[] {
  return role === "member" ? events.filter((e) => !e.sealed || e.author === device) : events;
}

/**
 * Rebuilds the circle from its events. Every device runs this and checks roles for
 * itself, so a modified client cannot broadcast to anyone else. Events can arrive
 * in any order, by any route, more than once.
 */
export function buildCircle(events: OpenedEvent[], now: number): CircleState {
  const seen = new Set<string>();
  const ordered = [...events].sort(byOrder).filter((e) => {
    const key = `${e.author}:${e.seq}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });

  const roles = new Map<Id, { householdId: Id; role: Role }>();
  const removed = new Set<Id>();
  const profile = new Map<Id, Body<"profile">>();
  const status = new Map<Id, Body<"status">>();
  const offers = new Map<Id, Body<"offer"> & { householdId: Id }>();
  const broadcasts = new Map<Id, Body<"broadcast"> & { householdId: Id }>();
  const rallies = new Map<Id, Body<"rally">>();
  const claims = new Map<Id, Map<Id, boolean>>();
  const statusTimes = new Map<Id, number[]>();

  for (const { author, body } of ordered) {
    if (body.t === "member") {
      const founding = roles.size === 0 && removed.size === 0 && body.op === "add" && body.deviceId === author;
      if (!founding && roles.get(author)?.role !== "lead") continue;
      const known = roles.get(body.deviceId);
      if (body.op === "remove") { roles.delete(body.deviceId); removed.add(body.deviceId); }
      else if (body.op === "add" && !removed.has(body.deviceId)) {
        roles.set(body.deviceId, { householdId: body.householdId, role: founding ? "lead" : body.role ?? "member" });
      } else if (body.op === "role" && known && body.role) known.role = body.role;
      continue;
    }

    const member = roles.get(author);
    if (!member) continue;
    const { householdId } = member;
    const isLead = member.role === "lead";
    switch (body.t) {
      case "profile": profile.set(householdId, body); break;
      case "status": {
        const times = (statusTimes.get(author) ?? []).filter((t) => t > body.at - 3_600_000);
        // A sealed copy of the same status shares its time and is not a second change.
        if (!times.includes(body.at)) {
          if (times.length >= LIMITS.statusPerHour) break;
          times.push(body.at);
        }
        statusTimes.set(author, times);
        status.set(householdId, body);
        break;
      }
      case "offer": {
        const old = offers.get(body.offerId);
        if (!old || old.householdId === householdId) offers.set(body.offerId, { ...body, householdId });
        break;
      }
      case "claim": {
        const list = claims.get(body.requestId) ?? new Map<Id, boolean>();
        list.set(householdId, body.active);
        claims.set(body.requestId, list);
        break;
      }
      case "broadcast":
        if (!isLead) break;
        if (body.replaces) broadcasts.delete(body.replaces);
        broadcasts.set(body.broadcastId, {
          ...body, householdId, expiresAt: Math.min(body.expiresAt, body.at + LIMITS.broadcastMaxMs),
        });
        break;
      case "rally": if (isLead) rallies.set(body.rallyId, body); break;
    }
  }

  const ids = [...new Set([...roles.values()].map((r) => r.householdId))];
  const nameOf = (id: Id) => profile.get(id)?.unitLabel || profile.get(id)?.displayName || "Unnamed home";

  const households = ids.map((householdId): HouseholdView => {
    const p = profile.get(householdId), s = status.get(householdId);
    const view: HouseholdView = { householdId, displayName: p?.displayName ?? "Unnamed home", unitLabel: p?.unitLabel, shown: "NO_REPLY" };
    if (!s) return view;
    // An OK goes stale. A need never disappears on its own.
    view.shown = s.status === "OK" && now - s.at > LIMITS.okFreshMs ? "NOT_CONFIRMED" : s.status;
    view.at = s.at;
    view.note = s.note;
    if (s.place && s.placeExpiresAt !== undefined && s.placeExpiresAt > now) view.place = s.place;
    return view;
  });

  const requests: HelpRequest[] = [];
  for (const h of households) {
    if (h.shown !== "NEED_WATER" && h.shown !== "NEED_POWER" && h.shown !== "NEED_MEDICAL") continue;
    const requestId = `${h.householdId}:${h.at}`;
    const helpers = [...(claims.get(requestId) ?? [])]
      .filter(([id, active]) => active && ids.includes(id) && id !== h.householdId).map(([id]) => id);
    requests.push({
      requestId, householdId: h.householdId, who: nameOf(h.householdId), status: h.shown, at: h.at!,
      note: h.note, place: h.place, placeExpiresAt: h.place ? status.get(h.householdId)!.placeExpiresAt : undefined, helpers,
    });
  }
  // Medical first, then requests nobody has picked up, then the oldest.
  requests.sort((a, b) => Number(b.status === "NEED_MEDICAL") - Number(a.status === "NEED_MEDICAL")
    || a.helpers.length - b.helpers.length || a.at - b.at);

  const current = (id: Id) => ids.includes(id);
  return {
    roles, households, requests,
    broadcasts: [...broadcasts.values()].filter((b) => b.expiresAt > now)
      .sort((a, b) => b.at - a.at).map(({ householdId, ...b }) => ({ ...b, from: profile.get(householdId)?.displayName ?? "A lead" })),
    offers: [...offers.values()].filter((o) => o.active && current(o.householdId))
      .map((o) => ({ ...o, who: nameOf(o.householdId) })),
    rallies: [...rallies.values()].filter((r) => r.active),
  };
}

export function countStatuses(households: HouseholdView[]): Record<HouseholdView["shown"], number> {
  const counts = { OK: 0, NEED_WATER: 0, NEED_POWER: 0, NEED_MEDICAL: 0, CAN_HELP: 0, NOT_CONFIRMED: 0, NO_REPLY: 0 };
  for (const h of households) counts[h.shown] += 1;
  return counts;
}
