import { expect, it } from "vitest";
import { directionOf, roughMetres, spotFrom, turnTo } from "./around";

const at = (lat: number, lon: number) => ({ by: "point" as const, lat, lon, accuracyM: 10 });

it("finds distance and bearing", () => {
  const east = spotFrom({ lat: 0, lon: 0 }, at(0, 0.001));
  expect(east.bearing).toBeCloseTo(90);
  expect(east.distanceM).toBeCloseTo(111.3, 1);
  expect(spotFrom({ lat: 0, lon: 0 }, at(-0.001, 0)).bearing).toBeCloseTo(180);
});
it("turns the short way across north", () => {
  expect(turnTo(10, 350)).toBe(20);
  expect(turnTo(350, 10)).toBe(-20);
});
it("gives plain directions", () => {
  const s = { distanceM: 60, bearing: 270 };
  expect([0, 270, 90, 200].map((h) => directionOf(s, h))).toEqual(["left", "ahead", "behind", "right"]);
  expect(directionOf({ distanceM: 12, bearing: 0 }, 180)).toBe("here");
  expect(roughMetres(63)).toBe(60);
});
