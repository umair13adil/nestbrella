import { describe, expect, it } from "vitest";
import { emptyVault, type InventoryItem, type Need, type PersonalVault } from "@nestbrella/vault";
import {
  addMonths, coverFor, expiringItems, openTasks, readLabelDate, readQuickAdd, shownDays, weekTasks, windows,
  type CatalogueItem, type RulePack,
} from "../src";
import rulePack from "../../../content/rule-packs/generic-metric.json";
import products from "../../../content/products/common.json";
import vectors from "../vectors.json";

const pack = rulePack as RulePack;
const catalogue = products.items as CatalogueItem[];
const today = "2026-12-24";

function vault(people: number, items: Partial<InventoryItem>[] = []): PersonalVault {
  const v = emptyVault(pack.id, pack.targetDays);
  v.household.people = Array.from({ length: people }, (_, i) => ({ id: `p${i}`, label: "", band: "adult" as const }));
  v.inventory = items.map((x, i) => ({ id: `i${i}`, need: "water", name: "x", qty: 1, each: 1, unit: "L", enteredBy: "manual", ...x }));
  return v;
}

describe("cover vectors", () => {
  for (const c of vectors.cover) it(c.name, () => {
    const need = c.need as Need;
    const unit = pack.rates.find((r) => r.need === need)!.unit;
    const v = vault(c.people, c.items.map((x) => ({ ...x, need, unit })));
    v.household.targetDays = c.targetDays;
    const cover = coverFor(v.household, v.inventory, need, pack, c.today)!;
    expect(cover.days).toBeCloseTo(c.days, 6);
    expect(shownDays(cover.days)).toBeCloseTo(c.shown, 6);
    expect(cover.gap).toBeCloseTo(c.gap, 6);
  });
  it("gives zero, not NaN, for an empty household", () => {
    expect(coverFor(vault(0).household, [], "water", pack, today)!.days).toBe(0);
  });
  it("fills one window per day", () => expect(windows(1.25, 3)).toEqual([1, 0.25, 0]));
});

describe("label dates", () => {
  for (const c of vectors.labelDates) it(c.text, () => expect(readLabelDate(c.text)).toEqual(c.dates));
  it("keeps month ends inside the month", () => expect(addMonths("2026-08-31", 6)).toBe("2027-02-28"));
});

describe("tasks", () => {
  it("matches the worked water example", () => {
    const v = vault(4, [{ each: 19 }]);
    v.emergencyNumber = "112";
    const [first] = openTasks(v, pack, today);
    expect(first!.id).toBe("water");
    expect(first!.supply).toMatchObject({ steps: 2, amount: 10 });
    expect(shownDays(first!.supply!.daysAfter)).toBe(1.9);
  });
  it("puts a missing emergency number first and still includes water in the same week", () => {
    const week = weekTasks(openTasks(vault(4), pack, today), pack);
    expect(week.map((t) => t.id)).toEqual(["emergency-number", "water"]);
  });
  it("orders by tier before anything else", () => {
    const tiers = openTasks(vault(2), pack, today).map((t) => t.tier);
    expect(tiers).toEqual([...tiers].sort());
  });
  it("asks only for the steps still missing", () => {
    const water = openTasks(vault(1, [{ each: 8 }]), pack, today).find((t) => t.id === "water")!;
    expect(water.supply!.steps).toBe(1);
  });
  it("has nothing to ask when every gap is closed", () => {
    const v = vault(1, [{ each: 12 }, { need: "food", unit: "kcal", each: 9000 }, { need: "power", unit: "Wh", each: 60 },
      { need: "comms", unit: "count", light: true }]);
    v.emergencyNumber = "112"; v.printedOn = today;
    v.contacts = [{ id: "c", name: "S", phone: "1", outOfArea: true }];
    v.rallyPoints = [{ id: "r", label: "Gate", directions: "" }];
    v.shutoffs = [{ kind: "water", where: "Under the sink" }];
    expect(openTasks(v, pack, today)).toEqual([]);
  });
  it("lists items close to their date, soonest first", () => {
    const v = vault(1, [{ expires: "2027-01-10" }, { expires: "2026-12-20" }, { expires: "2028-01-01" }, {}]);
    expect(expiringItems(v.inventory, pack, today).map((d) => d.daysLeft)).toEqual([-4, 17]);
  });
});

describe("quick add", () => {
  const read = (s: string) => readQuickAdd(s, catalogue)!;
  it("reads count, size and food", () => {
    expect(read("2 x 5 L water").item).toMatchObject({ need: "water", qty: 2, each: 5, unit: "L" });
    expect(read("6 tins beans 400 g")).toMatchObject({ item: { need: "food", qty: 6, each: 340 }, unsure: [] });
    expect(read("rice 5kg").item).toMatchObject({ qty: 1, each: 17500 });
    expect(read("3 power banks").item).toMatchObject({ need: "power", qty: 3, each: 22.5 });
    expect(read("500 ml water").item.each).toBe(0.5);
  });
  it("does not take a battery rating for a count", () => expect(read("power bank 10,000 mAh").item.qty).toBe(1));
  it("prefers the longer match", () => expect(read("milk powder 1 kg").item.each).toBe(5000));
  it("marks a light", () => expect(read("1 torch").item.light).toBe(true));
  it("says what it could not work out", () => {
    expect(read("water").unsure).toEqual(["qty", "each"]);
    expect(read("2 jars of pickle").unsure).toEqual(["need", "each"]);
    expect(readQuickAdd("  ", catalogue)).toBeUndefined();
  });
});
