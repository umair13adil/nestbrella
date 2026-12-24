import type { Task } from "@nestbrella/engine";
import type { CircleState, HouseholdView, OfferKind, Status } from "@nestbrella/circle";
import type { InventoryItem, Need, Unit } from "@nestbrella/vault";
import { daysBetween, shownDays } from "@nestbrella/engine";
import { longDate, number, t, until } from "./i18n";

export const needName = (n: Need): string => ({
  water: t("Water"), food: t("Food"), power: t("Phone power"), medical: t("First aid"), documents: t("Documents"),
  cash: t("Cash"), comms: t("Light and news"), sanitation: t("Hygiene"), evacuation: t("Go bag"),
})[n];

export const unitName = (u: Unit): string => ({ L: t("L"), kcal: t("kcal"), Wh: t("Wh"), count: "" })[u];
export const amount = (n: number, u: Unit) => (u === "count" ? number(n) : `${number(n, 1)} ${unitName(u)}`);

/** Water reads best as litres, everything else as a number of packs. */
export const itemAmount = (i: InventoryItem) => (i.unit === "L" ? amount(i.qty * i.each, "L") : `× ${number(i.qty)}`);

export function itemDate(i: InventoryItem, today: string): string {
  if (!i.expires) return "";
  const left = daysBetween(today, i.expires);
  if (left < 0) return i.refill ? t("Time to refill") : t("Past its date, so not counted");
  return i.refill ? t("Refill {when}", { when: until(left) }) : t("Use by {date}", { date: longDate(i.expires) });
}

export function daysText(days: number, target: number): string {
  return t("{n} of {target} days", { n: shownDays(days), target });
}

export function taskTitle(task: Task): string {
  const n = task.supply?.steps ?? 0;
  switch (task.id) {
    case "water": return n === 1 ? t("Fill a clean 5 L bottle with water") : t("Fill {n} clean 5 L bottles with water", { n });
    case "food": return n === 1 ? t("Put aside a day of food for one person") : t("Put aside a day of food for {n} people", { n });
    case "power": return t("Charge a power bank and keep it full");
    case "emergency-number": return t("Save your emergency number");
    case "light": return t("Put a torch where everyone can find it");
    case "contact": return t("Choose a contact in another town");
    case "meeting-point": return t("Agree where to meet");
    case "shutoffs": return t("Find the water, power and gas shut-offs");
    case "print-pack": return t("Print your plan");
    default: return task.id;
  }
}

export function taskEffect(task: Task, people: number, target: number): string {
  const minutes = t("About {n} minutes.", { n: task.minutes });
  if (!task.supply) return minutes;
  const p = { from: shownDays(task.supply.daysBefore), to: shownDays(Math.min(task.supply.daysAfter, target)), n: people };
  const effect = task.id === "water" ? t("Takes you from {from} to {to} days of water for {n} people.", p)
    : task.id === "food" ? t("Takes you from {from} to {to} days of food for {n} people.", p)
    : t("Takes you from {from} to {to} days of phone power.", p);
  return `${minutes} ${effect}`;
}

export function taskWhy(task: Task): string {
  switch (task.id) {
    case "emergency-number": return t("It is the first thing you need, and numbers differ between countries. You type it, so it is never a guess.");
    case "water": return t("Water comes first because people can go without it for the shortest time.");
    case "light": return t("A torch is safer than candles, and most cuts happen without warning.");
    case "food": return t("Shops can close or run short at the same time as the power goes.");
    case "contact": return t("Someone outside the area may be easier to reach than people nearby.");
    case "meeting-point": return t("If phones are down, everyone still knows where to go.");
    case "power": return t("Your phone is your torch, your news and your way to reach people.");
    case "shutoffs": return t("Closing a valve early can stop a small leak becoming a big one.");
    default: return t("Paper works when batteries do not.");
  }
}

export const taskRoute: Record<string, string> = {
  "emergency-number": "/plan/number", light: "/supplies/add?what=1+torch", contact: "/plan/contacts", "meeting-point": "/plan/meet",
  shutoffs: "/plan/shutoffs", "print-pack": "/print", food: "/supplies/add?need=food", power: "/supplies/add?need=power",
};

export const statusName = (s: HouseholdView["shown"]): string => ({
  OK: t("OK"), NEED_WATER: t("needs water"), NEED_POWER: t("needs power"), NEED_MEDICAL: t("needs medical help"),
  CAN_HELP: t("can help"), NOT_CONFIRMED: t("not confirmed"), NO_REPLY: t("no reply"),
})[s];
export const statusButton = (s: Status): string => ({
  OK: t("We're OK"), CAN_HELP: t("Can help"), NEED_WATER: t("Need water"), NEED_POWER: t("Need power"), NEED_MEDICAL: t("Need medical help"),
})[s];
export const offerName = (k: OfferKind): string => ({
  first_aid: t("First aid"), nurse: t("Nurse"), electrical_solar: t("Electrical or solar"), mechanic: t("Mechanic"),
  charging: t("Charging point"), water: t("Water"), fridge: t("Fridge space"), transport: t("Transport"), other: t("Something else"),
})[k];
export const sourceName = (s: CircleState["broadcasts"][number]["source"]): string => ({
  official: t("Official source"), seen_by_lead: t("Seen in person"), unconfirmed: t("Not confirmed yet"),
})[s];
