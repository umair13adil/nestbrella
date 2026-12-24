import type { CatalogueItem, RulePack } from "@nestbrella/engine";
import type { InventoryItem } from "@nestbrella/vault";
import rulePack from "../../../content/rule-packs/generic-metric.json";
import products from "../../../content/products/common.json";
import water from "../../../content/guides/en/store-water.json";
import fridge from "../../../content/guides/en/fridge.json";
import fumes from "../../../content/guides/en/carbon-monoxide.json";
import touch from "../../../content/guides/en/stay-in-touch.json";
import bag from "../../../content/guides/en/go-bag.json";
import map from "../../../content/community-map/en/example.json";

export const pack = rulePack as RulePack;
export const catalogue = products.items as CatalogueItem[];
export type Product = Pick<InventoryItem, "name" | "need" | "unit" | "each"> & { barcode: string; label?: string };
export const sampleProducts = products.samples as Product[];

export interface Guide {
  id: string; title: string; summary: string; reviewed: boolean; checkedOn: string;
  sources: { title: string; url: string }[];
  sections: { title: string; points: string[] }[];
}
export const guides: Guide[] = [water, fridge, fumes, touch, bag];

/** A wide area on the public map. `at` is the middle of the whole area, not of any circle in it. */
export interface Area { id: string; name: string; at: [number, number]; region: string; does: string[] }
export interface CommunityMap {
  example: boolean;
  rules: { circlesPerArea: number; homesPerArea: number; circlesPerActivity: number; updatesPerYear: number };
  kinds: { id: string; name: string }[];
  activities: { id: string; kind: string; name: string; idea: string }[];
  areas: Area[];
}
export const communityMap = { ...map, areas: map.areas.map((a) => ({ ...a, at: a.at as [number, number] })) };
