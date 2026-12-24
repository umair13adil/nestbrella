import type { InventoryItem } from "@nestbrella/vault";

export interface CatalogueItem {
  id: string; name: string; words: string[];
  need: InventoryItem["need"]; unit: InventoryItem["unit"];
  each: number; perKg?: number; perLitre?: number; tag?: string;
}
export interface QuickAdd {
  item: Pick<InventoryItem, "need" | "name" | "qty" | "each" | "unit" | "light">;
  /** Fields the text did not settle. The form highlights them. */
  unsure: ("qty" | "each" | "need")[];
}

const NUM = String.raw`(\d+(?:[.,]\d+)?)`;
const SIZE = new RegExp(`${NUM}\\s*(kg|g|ml|litres?|liters?|l)(?![a-z])`, "i");
const num = (s: string) => Number(s.replace(",", "."));

/** Reads one line such as "2 x 5 L water" or "6 tins beans 400 g". Rules only, no AI. */
export function readQuickAdd(line: string, catalogue: CatalogueItem[]): QuickAdd | undefined {
  const text = line.trim();
  if (!text) return undefined;
  const lower = ` ${text.toLowerCase().replace(/[^\p{L}\p{N}.,]+/gu, " ")} `;

  let found: CatalogueItem | undefined;
  let longest = 0;
  for (const c of catalogue) {
    for (const w of c.words) {
      if (w.length > longest && lower.includes(` ${w} `)) { found = c; longest = w.length; }
    }
  }

  const size = SIZE.exec(text);
  // A battery rating is part of the name, never a count.
  const rest = (size ? text.replace(size[0], " ") : text).replace(/\d[\d.,]*\s*mah/gi, " ");
  const count = new RegExp(`(?:^|\\s)${NUM}(?=\\s|x|$)`, "i").exec(rest);
  const qty = count ? num(count[1]!) : 1;
  const unsure: QuickAdd["unsure"] = [];
  if (!count && !size) unsure.push("qty");

  if (!found) {
    return { item: { need: "food", name: text, qty, each: 0, unit: "kcal" }, unsure: [...unsure, "need", "each"] };
  }

  let each = found.each;
  if (size) {
    const amount = num(size[1]!);
    const u = size[2]!.toLowerCase();
    const kg = u === "kg" ? amount : u === "g" ? amount / 1000 : undefined;
    const litres = u === "ml" ? amount / 1000 : u.startsWith("l") ? amount : undefined;
    if (kg !== undefined && found.perKg) each = kg * found.perKg;
    else if (litres !== undefined && found.perLitre) each = litres * found.perLitre;
    else unsure.push("each");
  } else if (found.unit !== "count") {
    unsure.push("each");
  }
  const name = size ? `${found.name}, ${size[1]} ${size[2]}` : found.name;
  return {
    item: { need: found.need, name, qty, each, unit: found.unit, ...(found.tag === "light" ? { light: true } : {}) },
    unsure,
  };
}
