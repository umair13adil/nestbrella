import type { Need, Unit } from "@nestbrella/vault";

export interface Source { title: string; url?: string; says: string }
export interface Rate { need: Need; unit: Unit; amount: number; per: "person" | "household"; source: Source }
export type PlanCheck =
  | "emergencyNumber" | "light" | "outOfAreaContact" | "rallyPoint" | "shutoffs" | "printedPack";

interface TaskBase { id: string; tier: number; minutes: number; cost: number }
export interface SupplyRule extends TaskBase { kind: "supply"; need: Need; step: { amount: number; max: number } }
export interface PlanRule extends TaskBase { kind: "plan"; check: PlanCheck }
export type TaskRule = SupplyRule | PlanRule;

export interface RulePack {
  id: string;
  name: string;
  reviewed: boolean;
  checkedOn: string;
  targetDays: number;
  weekMinutes: number;
  maxTasksPerWeek: number;
  expiringWithinDays: number;
  refillWaterAfterMonths: number;
  rates: Rate[];
  tasks: TaskRule[];
}

export interface Cover {
  need: Need;
  unit: Unit;
  /** Usable stock, expired items excluded. */
  have: number;
  expired: number;
  perDay: number;
  /** Exact days. Use shownDays() for display. */
  days: number;
  targetDays: number;
  /** Amount still missing to reach the target, never negative. */
  gap: number;
  rate: Rate;
}

export interface Task {
  id: string;
  rule: TaskRule;
  tier: number;
  minutes: number;
  cost: number;
  /** Cover divided by target, 0 for a missing plan item. */
  progress: number;
  /** For supply tasks: how many steps of rule.step.amount to do now, and what that changes. */
  supply?: { steps: number; amount: number; daysBefore: number; daysAfter: number };
}
