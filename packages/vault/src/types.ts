/**
 * Private household data. It stays on this household's own devices.
 * Nothing in packages/circle may import from here (see docs/architecture.md).
 */
export type Id = string;
/** Calendar date without a time, "2027-03-01". */
export type IsoDate = string;

export type Need =
  | "water" | "food" | "power" | "medical" | "documents"
  | "cash" | "comms" | "sanitation" | "evacuation";
export type Unit = "L" | "kcal" | "Wh" | "count";

export type AgeBand = "infant" | "child" | "adult" | "older";
export type Hazard =
  | "outage" | "water_cut" | "telecom" | "heat" | "cold" | "flood"
  | "storm" | "quake" | "supply_delay" | "evacuation";

export interface Person { id: Id; label: string; band: AgeBand }

export interface Household {
  people: Person[];
  pets: number;
  dwelling: "apartment" | "house" | "shared";
  hazards: Hazard[];
  targetDays: number;
  rulePackId: string;
}

export interface InventoryItem {
  id: Id;
  need: Need;
  name: string;
  /** Number of packs, bottles or tins. */
  qty: number;
  /** Usable amount in one pack, in `unit`. */
  each: number;
  unit: Unit;
  expires?: IsoDate;
  /** Set when the date is a refill date (home-filled water), not a printed one. */
  refill?: boolean;
  /** Counts as a light source for the plan check. */
  light?: boolean;
  containerId?: Id;
  barcode?: string;
  enteredBy: "rough" | "manual" | "scan";
}

/** A box with a printed QR label. The label holds only the random markerId. */
export interface StorageContainer {
  id: Id;
  label: string;
  markerId: Id;
  /** Contents stay hidden until the encrypted vault is unlocked. */
  locked?: boolean;
}
export interface Contact { id: Id; name: string; phone: string; outOfArea: boolean }
export interface PrivateRallyPoint { id: Id; label: string; directions: string }
export interface Shutoff { kind: "water" | "power" | "gas"; where: string }

export interface PersonalVault {
  schema: 1;
  /** True while the vault holds the built-in sample household. */
  sample: boolean;
  household: Household;
  inventory: InventoryItem[];
  containers: StorageContainer[];
  contacts: Contact[];
  rallyPoints: PrivateRallyPoint[];
  shutoffs: Shutoff[];
  /** Typed or confirmed by the user. The app never guesses it. */
  emergencyNumber: string;
  printedOn?: IsoDate;
  taskLog: { taskId: string; doneOn: IsoDate; itemId?: Id }[];
  /** Answers remembered for barcodes the app did not know. */
  knownBarcodes: Record<string, Pick<InventoryItem, "name" | "need" | "unit" | "each">>;
}
