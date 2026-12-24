import type { PersonalVault } from "./types";

/** Each platform supplies its own store: IndexedDB on the web, files or SQLite on iOS. */
export interface VaultStore {
  load(): Promise<PersonalVault | undefined>;
  save(vault: PersonalVault): Promise<void>;
  clear(): Promise<void>;
}

export function newId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

export function emptyVault(rulePackId: string, targetDays: number): PersonalVault {
  return {
    schema: 1,
    sample: false,
    household: { people: [], pets: 0, dwelling: "apartment", hazards: [], targetDays, rulePackId },
    inventory: [], containers: [], contacts: [], rallyPoints: [], shutoffs: [],
    emergencyNumber: "", taskLog: [], knownBarcodes: {},
  };
}

export class BackupError extends Error {}

/** Reads a plain JSON backup. Throws BackupError when the file is not one of ours. */
export function parseBackup(text: string): PersonalVault {
  let value: unknown;
  try { value = JSON.parse(text); } catch { throw new BackupError("not-json"); }
  const v = value as Partial<PersonalVault> | null;
  const lists = ["inventory", "containers", "contacts", "rallyPoints", "shutoffs", "taskLog"] as const;
  if (typeof v !== "object" || v === null || v.schema !== 1 || !Array.isArray(v.household?.people)
    || typeof v.emergencyNumber !== "string" || typeof v.knownBarcodes !== "object" || v.knownBarcodes === null
    || lists.some((k) => !Array.isArray(v[k]))) throw new BackupError("not-a-backup");
  const badItem = v.inventory!.some((i) => !Number.isFinite(i.qty) || !Number.isFinite(i.each) || i.qty < 0 || i.each < 0);
  if (badItem) throw new BackupError("bad-amount");
  return v as PersonalVault;
}
