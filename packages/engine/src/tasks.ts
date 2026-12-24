import type { IsoDate, PersonalVault } from "@nestbrella/vault";
import type { PlanCheck, RulePack, Task } from "./types";
import { coverFor, isExpired } from "./cover";

function planDone(vault: PersonalVault, check: PlanCheck, today: IsoDate): boolean {
  switch (check) {
    case "emergencyNumber": return vault.emergencyNumber.trim() !== "";
    case "light": return vault.inventory.some((i) => i.light && i.qty > 0 && !isExpired(i, today));
    case "outOfAreaContact": return vault.contacts.some((c) => c.outOfArea && c.phone.trim() !== "");
    case "rallyPoint": return vault.rallyPoints.length > 0;
    case "shutoffs": return vault.shutoffs.some((s) => s.where.trim() !== "");
    case "printedPack": return vault.printedOn !== undefined;
  }
}

/**
 * Every open gap in a fixed order: life-safety tier, then lowest cover against target,
 * then fewest minutes, then lowest cost, then rule id. There are no hidden weights.
 */
export function openTasks(vault: PersonalVault, pack: RulePack, today: IsoDate): Task[] {
  const tasks: Task[] = [];
  for (const rule of pack.tasks) {
    const base = { id: rule.id, rule, tier: rule.tier, minutes: rule.minutes, cost: rule.cost };
    if (rule.kind === "plan") {
      if (!planDone(vault, rule.check, today)) tasks.push({ ...base, progress: 0 });
      continue;
    }
    const cover = coverFor(vault.household, vault.inventory, rule.need, pack, today);
    if (!cover || cover.gap <= 1e-9) continue;
    const steps = Math.min(rule.step.max, Math.ceil(cover.gap / rule.step.amount - 1e-9));
    const amount = steps * rule.step.amount;
    tasks.push({
      ...base,
      progress: cover.days / cover.targetDays,
      supply: { steps, amount, daysBefore: cover.days, daysAfter: (cover.have + amount) / cover.perDay },
    });
  }
  return tasks.sort((a, b) =>
    a.tier - b.tier || a.progress - b.progress || a.minutes - b.minutes || a.cost - b.cost
    || (a.id < b.id ? -1 : 1));
}

/** Takes tasks from the top until the week's minutes are used, up to the pack's maximum. */
export function weekTasks(open: Task[], pack: RulePack): Task[] {
  const week: Task[] = [];
  let used = 0;
  for (const task of open) {
    if (used >= pack.weekMinutes || week.length >= pack.maxTasksPerWeek) break;
    week.push(task);
    used += task.minutes;
  }
  return week;
}
