import type { Household, InventoryItem, IsoDate, Need, PersonalVault } from "@nestbrella/vault";
import type { Cover, RulePack } from "./types";
import { daysBetween } from "./dates";

export const isExpired = (item: InventoryItem, today: IsoDate) =>
  item.expires !== undefined && item.expires < today;

/** Days of cover = usable quantity / (people x daily rate). Expired items count as zero. */
export function coverFor(
  household: Household, inventory: InventoryItem[], need: Need, pack: RulePack, today: IsoDate,
): Cover | undefined {
  const rate = pack.rates.find((r) => r.need === need);
  if (!rate) return undefined;
  let have = 0;
  let expired = 0;
  for (const item of inventory) {
    if (item.need !== need || item.unit !== rate.unit) continue;
    if (isExpired(item, today)) expired += item.qty * item.each;
    else have += item.qty * item.each;
  }
  const perDay = rate.amount * (rate.per === "person" ? household.people.length : 1);
  const days = perDay > 0 ? have / perDay : 0;
  const gap = Math.max(0, perDay * household.targetDays - have);
  return { need, unit: rate.unit, have, expired, perDay, days, targetDays: household.targetDays, gap, rate };
}

export function allCover(vault: PersonalVault, pack: RulePack, today: IsoDate): Cover[] {
  return pack.rates.map((r) => coverFor(vault.household, vault.inventory, r.need, pack, today)!);
}

/** Days for display: rounded down to 0.05, so the app never overstates cover. */
export function shownDays(days: number): number {
  return Math.floor(days * 20 + 1e-9) / 20;
}

/** Fill of each window, one per target day: 1.25 of 3 gives [1, 0.25, 0]. */
export function windows(days: number, targetDays: number): number[] {
  return Array.from({ length: targetDays }, (_, i) => Math.min(1, Math.max(0, shownDays(days) - i)));
}

export interface DatedItem { item: InventoryItem; daysLeft: number }

/** Items past their date or close to it, soonest first. */
export function expiringItems(inventory: InventoryItem[], pack: RulePack, today: IsoDate): DatedItem[] {
  return inventory
    .filter((i) => i.expires !== undefined && i.qty > 0)
    .map((item) => ({ item, daysLeft: daysBetween(today, item.expires!) }))
    .filter((d) => d.daysLeft <= pack.expiringWithinDays)
    .sort((a, b) => a.daysLeft - b.daysLeft);
}
