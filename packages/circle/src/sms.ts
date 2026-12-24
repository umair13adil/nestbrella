import type { Status } from "./types";

const WORDS: Record<Status, string> = {
  OK: "OK", NEED_WATER: "NEED WATER", NEED_POWER: "NEED POWER", NEED_MEDICAL: "NEED MEDICAL", CAN_HELP: "CAN HELP",
};

/** SMS is not private, so the template carries no names and no medical detail. */
export function statusSms(unit: string, status: Status, people: number, time: string): string {
  const u = unit.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 8) || "X";
  return `PREP ${u} ${WORDS[status]} ${people}P ${time}`;
}

export function readStatusSms(text: string): { unit: string; status: Status; people: number; time: string } | undefined {
  const m = /^\s*PREP ([A-Z0-9]{1,8}) (OK|NEED WATER|NEED POWER|NEED MEDICAL|CAN HELP) (\d{1,3})P ([0-2]\d:[0-5]\d)\s*$/i.exec(text);
  if (!m) return undefined;
  return { unit: m[1]!.toUpperCase(), status: m[2]!.toUpperCase().replace(" ", "_") as Status, people: +m[3]!, time: m[4]! };
}
