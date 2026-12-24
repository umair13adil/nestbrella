import { readLabelDate } from "@nestbrella/engine";
import { newId, type InventoryItem } from "@nestbrella/vault";
import { useRef, useState } from "react";
import { useApp, useVault } from "../app-state";
import { readProductPhoto, useCamera } from "../camera";
import { Button, Choices, Field, Screen } from "../components";
import { sampleProducts, type Product } from "../content";
import { longDate, t } from "../i18n";
import { go } from "../router";
import { WhichDate } from "./Supplies";

interface Draft extends Product { qty: number; known: boolean; dateText: string; date?: string; eachText: string }

export function Scan() {
  const { update, say } = useApp();
  const vault = useVault();
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [cameraOn, setCameraOn] = useState(false);
  const [message, setMessage] = useState("");
  const video = useRef<HTMLVideoElement>(null);
  const seen = useRef<{ code: string; at: number }>({ code: "", at: 0 });
  const nextSample = useRef(0);

  function found(barcode: string) {
    const product = vault.knownBarcodes[barcode] ?? sampleProducts.find((p) => p.barcode === barcode);
    const label = sampleProducts.find((p) => p.barcode === barcode)?.label ?? "";
    setDrafts((list) => list.some((d) => d.barcode === barcode)
      ? list.map((d) => (d.barcode === barcode ? { ...d, qty: d.qty + 1 } : d))
      : [{ name: "", need: "food", unit: "kcal", each: 0, ...product, barcode, qty: 1, known: !!product, dateText: label, eachText: "" }, ...list]);
    setMessage(product ? t("Added. Point at the next one") : t("New to me. Tell me what it is below"));
  }

  const camera = useCamera(video, "product", cameraOn, ([code]) => {
    if (!code) return;
    // One item counts once until it has been out of the picture for a second.
    const again = code.text === seen.current.code && Date.now() - seen.current.at < 1000;
    seen.current = { code: code.text, at: Date.now() };
    if (!again) found(code.text);
  });

  async function photo(file: File | undefined) {
    if (!file) return;
    const [code] = await readProductPhoto(file).catch(() => []);
    if (code) found(code.text); else setMessage(t("No barcode found in that photo. Try closer, or type it instead."));
  }

  const set = (barcode: string, change: Partial<Draft>) =>
    setDrafts((list) => list.map((d) => (d.barcode === barcode ? { ...d, ...change } : d)));
  const dateOf = (d: Draft) => { const all = readLabelDate(d.dateText); return all.length === 1 ? all[0] : all.find((x) => x === d.date); };
  const eachOf = (d: Draft) => (d.known ? d.each : d.unit === "count" ? 1 : Number(d.eachText.replace(",", ".")));
  const ready = (d: Draft) => d.name.trim() !== "" && eachOf(d) > 0 && (d.dateText.trim() === "" || dateOf(d) !== undefined);
  const waiting = drafts.filter((d) => !ready(d)).length;

  function save() {
    const items = drafts.map((d): InventoryItem => ({
      id: newId(), name: d.name.trim(), need: d.need, unit: d.unit, each: eachOf(d), qty: d.qty,
      expires: dateOf(d), barcode: d.barcode, enteredBy: "scan",
    }));
    const learned = Object.fromEntries(drafts.filter((d) => !d.known)
      .map((d) => [d.barcode, { name: d.name.trim(), need: d.need, unit: d.unit, each: eachOf(d) }]));
    update((v) => ({ ...v, inventory: [...v.inventory, ...items], knownBarcodes: { ...v.knownBarcodes, ...learned } }));
    say(items.length === 1 ? t("Saved 1 item") : t("Saved {n} items", { n: items.length }));
    go("/supplies");
  }

  const trouble = { denied: t("The camera is blocked. You can allow it in your browser settings, use a photo, or type instead."),
    missing: t("No camera found. Use a photo of the barcode, or type instead."), failed: t("The camera stopped working. Use a photo, or type instead."),
    starting: t("Starting the camera"), on: "" }[camera];

  return (
    <Screen title={t("Scan to add")} backTo="/supplies">
      <div className="cols">
        <div className="stack">
          <div className="viewer">
            {cameraOn && <video ref={video} muted playsInline />}
            <svg viewBox="0 0 150 100" aria-hidden="true"><path d="M5 25V5H30M120 5H145V25M145 75V95H120M30 95H5V75" /></svg>
            <p className="pill" role="status">{message || (cameraOn ? trouble || t("Point at a barcode") : t("Camera is off"))}</p>
          </div>
          {cameraOn
            ? <Button kind="outline" onClick={() => setCameraOn(false)}>{t("Turn the camera off")}</Button>
            : <Button onClick={() => { setCameraOn(true); setMessage(""); }}>{t("Turn on the camera")}</Button>}
          <div className="row half">
            <label className="btn outline">{t("Use a photo")}
              <input type="file" accept="image/*" className="visually-hidden" onChange={(e) => { void photo(e.target.files?.[0]); e.target.value = ""; }} /></label>
            <Button kind="outline" onClick={() => found(sampleProducts[nextSample.current++ % sampleProducts.length]!.barcode)}>{t("Try a sample")}</Button>
          </div>
          <p className="hint">{t("Codes are read on this device. Photos are not kept.")} <a href="#/supplies/add">{t("Type it instead")}</a></p>
        </div>
        <section className="stack">
          <h2>{t("Check before saving")}</h2>
          {drafts.length === 0 && <p className="muted">{t("Things you scan wait here until you save them.")}</p>}
          {drafts.map((d) => (
            <div className="draft" key={d.barcode}>
              <div className="row between">
                <strong>{d.known ? d.name : t("Unknown barcode {code}", { code: d.barcode })}</strong>
                <span className="mini-step">
                  <button type="button" aria-label={t("One fewer")} onClick={() => (d.qty > 1 ? set(d.barcode, { qty: d.qty - 1 }) : setDrafts(drafts.filter((x) => x !== d)))}>−</button>
                  <output>{d.qty}</output>
                  <button type="button" aria-label={t("One more")} onClick={() => set(d.barcode, { qty: d.qty + 1 })}>+</button>
                </span>
              </div>
              {!d.known && (
                <>
                  <Field label={t("What is it?")} hint={t("You'll only be asked once for this barcode.")}>
                    <input value={d.name} onChange={(e) => set(d.barcode, { name: e.target.value })} /></Field>
                  <Choices label={t("Kind")} value={d.unit === "count" ? "other" : d.need} onChange={(k) => set(d.barcode,
                    k === "water" ? { need: "water", unit: "L" } : k === "food" ? { need: "food", unit: "kcal" } : { need: "comms", unit: "count" })}
                    options={[{ value: "food", label: t("Food") }, { value: "water", label: t("Water") }, { value: "other", label: t("Something else") }]} />
                  {d.unit !== "count" && <Field label={d.unit === "L" ? t("Litres in one") : t("Energy in one (kcal)")}>
                    <input inputMode="decimal" value={d.eachText} onChange={(e) => set(d.barcode, { eachText: e.target.value })} /></Field>}
                </>
              )}
              <Field label={t("Date on the label, if there is one")} hint={dateOf(d) ? t("Read as {date}", { date: longDate(dateOf(d)!) })
                : d.dateText && readLabelDate(d.dateText).length === 0 ? t("Not a date yet. Try 03/04/27 or June 2028.") : undefined}>
                <input value={d.dateText} onChange={(e) => set(d.barcode, { dateText: e.target.value, date: undefined })} /></Field>
              <WhichDate dates={readLabelDate(d.dateText)} chosen={d.date} onChoose={(date) => set(d.barcode, { date })} />
            </div>
          ))}
          {drafts.length > 0 && (
            <>
              <Button disabled={waiting > 0} onClick={save}>{drafts.length === 1 ? t("Save 1 item") : t("Save {n} items", { n: drafts.length })}</Button>
              {waiting > 0 && <p className="hint">{waiting === 1 ? t("1 item still needs an answer above.") : t("{n} items still need an answer above.", { n: waiting })}</p>}
            </>
          )}
        </section>
      </div>
    </Screen>
  );
}
