import type { Place } from "@nestbrella/circle";

export interface Spot { distanceM: number; bearing: number }
const rad = Math.PI / 180;

/** Distance and compass bearing between two points. Accurate enough for a few kilometres. */
export function spotFrom(here: { lat: number; lon: number }, place: Extract<Place, { by: "point" }>): Spot {
  const north = (place.lat - here.lat) * 111_320;
  const east = (place.lon - here.lon) * 111_320 * Math.cos(here.lat * rad);
  return { distanceM: Math.hypot(north, east), bearing: (Math.atan2(east, north) / rad + 360) % 360 };
}

/** Signed turn from where the phone points to the place: negative is left. */
export function turnTo(bearing: number, heading: number): number {
  return ((((bearing - heading) % 360) + 540) % 360) - 180;
}

export type Direction = "here" | "ahead" | "left" | "right" | "behind";
/** Phone location is off by several metres, so close places say "look for it" instead of pointing. */
export function directionOf(spot: Spot, heading: number): Direction {
  if (spot.distanceM < 20) return "here";
  const turn = turnTo(spot.bearing, heading);
  const size = Math.abs(turn);
  return size <= 25 ? "ahead" : size >= 135 ? "behind" : turn < 0 ? "left" : "right";
}

/** Rounded to 10 m, because anything finer would claim more than the phone knows. */
export const roughMetres = (m: number) => Math.max(10, Math.round(m / 10) * 10);
