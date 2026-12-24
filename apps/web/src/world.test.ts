import { expect, it } from "vitest";
import { communityMap as map } from "./content";
import { project, snap, VIEWS } from "./world";

it("publishes only the agreed fields, and no counts", () => {
  expect(Object.keys(map).sort()).toEqual(["activities", "areas", "example", "kinds", "rules"]);
  for (const a of map.areas) expect(Object.keys(a).sort()).toEqual(["at", "does", "id", "name", "region"]);
});

it("uses only activities from the fixed list, in the list's own order", () => {
  const order = map.activities.map((a) => a.id);
  for (const a of map.areas) {
    const at = a.does.map((d) => order.indexOf(d));
    expect(at, a.id).not.toContain(-1);
    expect(at, a.id).toEqual([...new Set(at)].sort((x, y) => x - y));
  }
});

it("gives no area a precise point", () => {
  for (const a of map.areas) for (const degrees of a.at) expect((degrees * 10) % 1, a.id).toBeCloseTo(0);
});

it("has a known region and kind for everything", () => {
  const kinds = map.kinds.map((k) => k.id);
  for (const a of map.areas) expect(VIEWS, a.id).toHaveProperty([a.region]);
  for (const a of map.activities) expect(kinds, a.id).toContain(a.kind);
  expect(new Set(map.areas.map((a) => a.id)).size).toBe(map.areas.length);
});

it("puts every area inside the view of its region", () => {
  for (const a of map.areas) {
    const { x } = snap(project(a.at)), [cx, , width] = VIEWS[a.region]!;
    expect(Math.abs(x - cx), a.id).toBeLessThan(width / 2);
  }
});
