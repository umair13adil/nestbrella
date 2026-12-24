import { newId, type AgeBand, type Hazard, type Household, type InventoryItem } from "@nestbrella/vault";
import { addMonths } from "@nestbrella/engine";
import { useState } from "react";
import { useApp } from "../app-state";
import { Button, Choices, Field, Logo, Stepper } from "../components";
import { catalogue, pack } from "../content";
import { t } from "../i18n";
import { go } from "../router";

export function Welcome() {
  const app = useApp();
  return (
    <div className="welcome">
      <Logo size={96} />
      <h1>Nestbrella</h1>
      <p className="lead">{t("Get your home ready for power, water and phone cuts, one small job a week.")}</p>
      <Button kind="lamp" onClick={() => { app.startOwn(); go("/setup"); }}>{t("Set up my home")}</Button>
      <Button kind="outline" onClick={() => { app.startSample(); go("/"); }}>{t("Look around with sample data")}</Button>
      <p>{t("No account. What you enter stays in this browser and is never sent anywhere.")}</p>
      <a href="#/map">{t("See the world community map")}</a>
    </div>
  );
}

const BANDS: { band: AgeBand; label: string }[] = [
  { band: "adult", label: "Adults" }, { band: "older", label: "Older adults" },
  { band: "child", label: "Children" }, { band: "infant", label: "Babies" },
];
const HAZARDS: { value: Hazard; label: string }[] = [
  { value: "outage", label: "Power cuts" }, { value: "water_cut", label: "Water cuts" }, { value: "telecom", label: "Phone or internet cuts" },
  { value: "heat", label: "Extreme heat" }, { value: "cold", label: "Extreme cold" }, { value: "flood", label: "Flooding" },
  { value: "storm", label: "Storms" }, { value: "quake", label: "Earthquakes" }, { value: "supply_delay", label: "Empty shops" },
  { value: "evacuation", label: "Having to leave" },
];
const ROUGH = [
  { key: "bigWater", label: "Large water bottles", hint: "About 5 litres each" },
  { key: "smallWater", label: "Smaller water bottles", hint: "About 1.5 litres each" },
  { key: "foodDays", label: "Days of food in the cupboard", hint: "For everyone, without shopping" },
  { key: "banks", label: "Charged power banks", hint: "About 10,000 mAh each" },
  { key: "torches", label: "Torches that work", hint: "Not counting phones" },
] as const;

export function Setup() {
  const app = useApp();
  const [step, setStep] = useState(0);
  const [people, setPeople] = useState<Record<AgeBand, number>>({ adult: 2, older: 0, child: 0, infant: 0 });
  const [pets, setPets] = useState(0);
  const [dwelling, setDwelling] = useState<Household["dwelling"]>("apartment");
  const [hazards, setHazards] = useState<Hazard[]>(["outage"]);
  const [rough, setRough] = useState({ bigWater: 0, smallWater: 0, foodDays: 0, banks: 0, torches: 0 });
  const [phone, setPhone] = useState("");
  const total = Object.values(people).reduce((a, b) => a + b, 0);

  function finish() {
    const list = BANDS.flatMap(({ band }) => Array.from({ length: people[band] }, () => ({ id: newId(), label: "", band })));
    const item = (x: Pick<InventoryItem, "need" | "name" | "qty" | "each" | "unit"> & Partial<InventoryItem>): InventoryItem =>
      ({ id: newId(), enteredBy: "rough", ...x });
    const refill = { expires: addMonths(app.today, pack.refillWaterAfterMonths), refill: true };
    const kcal = pack.rates.find((r) => r.need === "food")!.amount;
    const bank = catalogue.find((c) => c.id === "power-bank")!;
    app.update((v) => ({
      ...v,
      household: { ...v.household, people: list, pets, dwelling, hazards },
      emergencyNumber: phone.trim(),
      inventory: [
        item({ need: "water", name: t("Large water bottles"), qty: rough.bigWater, each: 5, unit: "L", ...refill }),
        item({ need: "water", name: t("Smaller water bottles"), qty: rough.smallWater, each: 1.5, unit: "L", ...refill }),
        item({ need: "food", name: t("Food in the cupboard, a rough guess"), qty: rough.foodDays, each: kcal * total, unit: "kcal" }),
        item({ need: "power", name: bank.name, qty: rough.banks, each: bank.each, unit: "Wh" }),
        item({ need: "comms", name: t("Torch"), qty: rough.torches, each: 1, unit: "count", light: true }),
      ].filter((i) => i.qty > 0),
    }));
    go("/");
  }

  const pages = [
    <section key="who">
      <h1>{t("Who lives with you?")}</h1>
      {BANDS.map(({ band, label }) => (
        <Stepper key={band} label={t(label)} value={people[band]} onChange={(n) => setPeople({ ...people, [band]: n })} />
      ))}
      <Stepper label={t("Pets")} value={pets} onChange={setPets} />
    </section>,
    <section key="where">
      <h1>{t("What is your home like?")}</h1>
      <Choices label={t("Type of home")} value={dwelling} onChange={setDwelling} options={[
        { value: "apartment", label: t("Flat") }, { value: "house", label: t("House") }, { value: "shared", label: t("Shared home") },
      ]} />
      <fieldset className="choices">
        <legend className="label">{t("What happens where you live? Pick any.")}</legend>
        <div>{HAZARDS.map((h) => {
          const on = hazards.includes(h.value);
          return <button key={h.value} type="button" aria-pressed={on}
            onClick={() => setHazards(on ? hazards.filter((x) => x !== h.value) : [...hazards, h.value])}>{t(h.label)}</button>;
        })}</div>
      </fieldset>
    </section>,
    <section key="have">
      <h1>{t("What do you have now?")}</h1>
      <p className="muted">{t("A rough answer is fine. You can scan things in later.")}</p>
      {ROUGH.map((r) => (
        <Stepper key={r.key} label={t(r.label)} hint={t(r.hint)} value={rough[r.key]} onChange={(n) => setRough({ ...rough, [r.key]: n })} />
      ))}
    </section>,
    <section key="call">
      <h1>{t("Who do you call in an emergency?")}</h1>
      <Field label={t("Your local emergency number")} hint={t("Numbers differ between countries, so the app never guesses. You can add it later.")}>
        <input type="tel" autoComplete="off" value={phone} onChange={(e) => setPhone(e.target.value)} />
      </Field>
    </section>,
  ];
  const last = step === pages.length - 1;
  return (
    <div className="screen setup">
      <p className="muted" aria-live="polite">{t("Step {n} of {total}", { n: step + 1, total: pages.length })}</p>
      {pages[step]}
      <div className="row stick">
        {step > 0 && <Button kind="outline" onClick={() => setStep(step - 1)}>{t("Back")}</Button>}
        <Button disabled={total === 0} onClick={last ? finish : () => setStep(step + 1)}>{last ? t("Show my first job") : t("Next")}</Button>
      </div>
    </div>
  );
}
