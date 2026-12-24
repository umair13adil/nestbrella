import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { RulePack } from "@nestbrella/engine";
import { emptyVault } from "@nestbrella/vault";
import { broadcastDraft, confirm, offerDraft, profileDraft, release, ShareError, statusDrafts, toBand } from "../src";
import rulePack from "../../../content/rule-packs/generic-metric.json";

const place = { by: "point" as const, lat: 1, lon: 2, accuracyM: 10 };

describe("share gate", () => {
  it("refuses anything the user has not confirmed", () => {
    const [d] = statusDrafts("OK", 1);
    expect(() => release(d!)).toThrow(ShareError);
    expect(release(confirm(d!, 2))).toEqual({ body: { t: "status", status: "OK", at: 1 }, sealed: false });
  });
  it("refuses fields that are not on the list", () => {
    const d = confirm(profileDraft("Amina", "Flat 12"), 1);
    (d.body as unknown as Record<string, unknown>).inventory = [{ name: "Drinking water" }];
    expect(() => release(d)).toThrow(/unexpected-field: inventory/);
  });
  it("refuses a body changed after the preview", () => {
    const d = confirm(offerDraft("o", "charging", "Can charge phones"), 1);
    (d.body as { note: string }).note = "something else";
    expect(() => release(d)).toThrow(/preview/);
  });
  it("seals medical requests and places", () => {
    expect(statusDrafts("NEED_MEDICAL", 1, { place }).map((d) => d.audience)).toEqual(["responders"]);
    const [open, sealed] = statusDrafts("NEED_WATER", 1, { place });
    expect(open).toMatchObject({ audience: "circle" });
    expect(open!.body).not.toHaveProperty("place");
    expect(sealed).toMatchObject({ audience: "responders", body: { place } });
    expect(() => release({ ...confirm(sealed!, 1), audience: "circle" })).toThrow(/must-be-sealed/);
  });
  it("never lets a notice outlive 72 hours or be empty", () => {
    const d = broadcastDraft("b", { severity: "info", text: " Tanker at 5 ", source: "official", at: 0, lastsMs: 1e12 });
    expect(d.body).toMatchObject({ text: "Tanker at 5", expiresAt: 72 * 3_600_000 });
    expect(() => broadcastDraft("b", { severity: "info", text: "  ", source: "official", at: 0 })).toThrow("empty-notice");
  });
  it("turns supplies into a coarse band only", () => {
    const v = emptyVault("p", 3);
    v.household.people = [{ id: "a", label: "", band: "adult" }];
    const band = (each: number) => toBand(v.household, [{ id: "w", need: "water", name: "w", qty: 1, each, unit: "L", enteredBy: "manual" }], "water", rulePack as RulePack, "2026-12-24");
    expect([0, 3.8, 11.4, 26.6].map(band)).toEqual([0, 1, 2, 3]);
  });
});

describe("package boundaries", () => {
  const imports = (dir: string) => readdirSync(new URL(`../../${dir}/src`, import.meta.url), { recursive: true, encoding: "utf8" })
    .filter((f) => f.endsWith(".ts"))
    .flatMap((f) => [...readFileSync(new URL(`../../${dir}/src/${f}`, import.meta.url), "utf8").matchAll(/(?:from|import)\s*\(?\s*["']([^"']+)["']/g)].map((m) => m[1]!));
  it("circle and protocol code cannot reach private data", () => {
    expect(imports("circle").length).toBeGreaterThan(0);
    for (const dir of ["circle", "protocol"]) {
      expect(imports(dir).filter((i) => !i.startsWith("./"))).toEqual([]);
    }
  });
  it("private data code does not know about the circle", () => {
    for (const dir of ["vault", "engine"]) expect(imports(dir).filter((i) => /circle|share|protocol/.test(i))).toEqual([]);
  });
});
