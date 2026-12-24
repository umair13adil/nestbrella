import { isExpired, readLabelDate, readQuickAdd, addMonths, type Cover } from "@nestbrella/engine";
import { newId, type InventoryItem, type Unit } from "@nestbrella/vault";
import { useState } from "react";
import { useApp, useVault } from "../app-state";
import { Button, Choices, Field, Icon, Screen, Sheet, Windows } from "../components";
import { catalogue, pack } from "../content";
import { amount, daysText, itemAmount, itemDate, needName, unitName } from "../format";
import { longDate, number, t } from "../i18n";
import { back, go, useRoute } from "../router";

export function Supplies() {
  const { covers, today } = useApp();
  const vault = useVault();
  const { query } = useRoute();
  const [openNeed, setOpenNeed] = useState(query.get("need") ?? "water");
  const [adding, setAdding] = useState(false);
  const items = [...vault.inventory].sort((a, b) => (a.expires ?? "9") < (b.expires ?? "9") ? -1 : 1);
  return (
    <Screen title={t("Supplies")}>
      <div className="cols">
        <div className="stack">
          {covers.map((c) => (
            <CoverCard key={c.need} cover={c} open={openNeed === c.need} toggle={() => setOpenNeed(openNeed === c.need ? "" : c.need)} />
          ))}
        </div>
        <section>
          <h2>{t("On the shelf")}</h2>
          {items.length === 0 && <p className="muted">{t("Nothing here yet. Scan a few tins or type what you have.")}</p>}
          {items.map((i) => {
            const old = isExpired(i, today);
            return (
              <a className="line" key={i.id} href={`#/supplies/edit/${i.id}`}>
                <span><strong>{i.name}</strong><span className={old ? "strong" : "muted"}>{itemDate(i, today) || needName(i.need)}</span></span>
                <span className="amount">{itemAmount(i)}</span>
              </a>
            );
          })}
          <div className="row links">
            <a href="#/around">{t("Look around with the camera")}</a>
            <a href="#/labels">{t("Boxes and labels")}</a>
          </div>
        </section>
      </div>
      <div className="row stick two-one">
        <Button onClick={() => go("/scan")}>{t("Scan to add")}</Button>
        <Button kind="outline" onClick={() => setAdding(true)}>{t("Type")}</Button>
      </div>
      {adding && <QuickAddSheet onClose={() => setAdding(false)} />}
    </Screen>
  );
}

function CoverCard({ cover: c, open, toggle }: { cover: Cover; open: boolean; toggle: () => void }) {
  const { household } = useVault();
  const u = unitName(c.unit);
  const people = household.people.length;
  return (
    <section className="card">
      <button type="button" className="cover" aria-expanded={open} onClick={toggle}>
        <span><span className="muted">{needName(c.need)}</span><strong className="big">{daysText(c.days, c.targetDays)}</strong></span>
        <Windows big days={c.days} target={c.targetDays} />
      </button>
      {open && (
        <div className="working">
          <strong>{t("How we worked it out")}</strong><br />
          {c.rate.per === "person"
            ? t("{have} {unit} ÷ ({people} people × {rate} {unit} a day)", { have: number(c.have, 1), unit: u, people, rate: c.rate.amount })
            : t("{have} {unit} ÷ {rate} {unit} a day", { have: number(c.have, 1), unit: u, rate: c.rate.amount })}
          <br />{t("= {n} days, rounded down", { n: number(Math.floor(c.days * 20 + 1e-9) / 20) })}
          {c.expired > 0 && <><br />{t("{n} not counted, because it is past its date.", { n: amount(c.expired, c.unit) })}</>}
          {household.pets > 0 && c.need !== "power" && <><br />{t("Your pets are not counted. Keep extra for them.")}</>}
          <br /><span className="muted">{t(c.rate.source.says)} {c.rate.source.url &&
            <a href={c.rate.source.url} target="_blank" rel="noreferrer">{c.rate.source.title}</a>}</span>
        </div>
      )}
    </section>
  );
}

function QuickAddSheet({ onClose }: { onClose: () => void }) {
  const [text, setText] = useState("");
  return (
    <Sheet title={t("What do you have?")} onClose={onClose}>
      <form className="stack" onSubmit={(e) => { e.preventDefault(); onClose(); go(`/supplies/add?what=${encodeURIComponent(text)}`); }}>
        <Field label={t("Type it the way you'd say it")} hint={t("For example: 6 tins beans 400 g, or 2 x 5 L water")}>
          <input autoFocus value={text} onChange={(e) => setText(e.target.value)} enterKeyHint="next" />
        </Field>
        <Button type="submit">{text.trim() ? t("Next") : t("Fill in a form instead")}</Button>
      </form>
    </Sheet>
  );
}

type Kind = "water" | "food" | "power" | "light" | "medical" | "sanitation" | "other";
const UNIT: Record<Kind, Unit> = { water: "L", food: "kcal", power: "Wh", light: "count", medical: "count", sanitation: "count", other: "count" };
const kindOf = (i: Pick<InventoryItem, "need" | "light">): Kind =>
  i.light ? "light" : i.need in UNIT ? (i.need as Kind) : "other";

export function ItemForm({ id }: { id?: string }) {
  const { today, update, say } = useApp();
  const vault = useVault();
  const { query } = useRoute();
  const existing = vault.inventory.find((i) => i.id === id);
  const typed = query.get("what") ? readQuickAdd(query.get("what")!, catalogue) : undefined;
  const start = existing ?? typed?.item;

  const [kind, setKind] = useState<Kind>(start ? kindOf(start) : ((query.get("need") as Kind | null) ?? "water"));
  const [name, setName] = useState(start?.name ?? "");
  const [qty, setQty] = useState(String(start?.qty ?? 1));
  const [each, setEach] = useState(start && !typed?.unsure.includes("each") ? String(start.each) : "");
  const [refill, setRefill] = useState(existing ? !!existing.refill : false);
  const [dateText, setDateText] = useState(existing?.expires && !existing.refill ? existing.expires : "");
  const [date, setDate] = useState(existing?.refill ? undefined : existing?.expires);
  const [box, setBox] = useState(existing?.containerId ?? "");
  const [tried, setTried] = useState(false);

  if (id && !existing) return <Screen title={t("Not found")} backTo="/supplies"><p>{t("This item is no longer on your shelf.")}</p></Screen>;

  const unit = UNIT[kind];
  const n = Number(qty.replace(",", "."));
  const e = unit === "count" ? 1 : Number(each.replace(",", "."));
  const dates = readLabelDate(dateText);
  const chosen = dates.length === 1 ? dates[0] : date && dates.includes(date) ? date : undefined;
  const errors = {
    name: name.trim() ? undefined : t("Give it a name"),
    qty: n > 0 && n <= 10_000 ? undefined : t("Enter a number above 0"),
    each: e > 0 && e <= 1_000_000 ? undefined : t("Enter how much is in one"),
    date: refill || !dateText.trim() || chosen ? undefined : dates.length ? t("Which date is it?") : t("Enter a date such as 03/04/27 or June 2028"),
  };

  function save() {
    setTried(true);
    if (Object.values(errors).some(Boolean)) return;
    const item: InventoryItem = {
      ...existing, id: existing?.id ?? newId(), enteredBy: existing?.enteredBy ?? "manual",
      need: kind === "light" || kind === "other" ? "comms" : kind, name: name.trim(), qty: n, each: e, unit,
      light: kind === "light" || undefined, containerId: box || undefined,
      refill: refill || undefined,
      expires: refill ? (existing?.refill ? existing.expires : addMonths(today, pack.refillWaterAfterMonths)) : chosen,
    };
    update((v) => ({ ...v, inventory: existing ? v.inventory.map((i) => (i.id === item.id ? item : i)) : [...v.inventory, item] }));
    say(existing ? t("Saved") : t("Added to your shelf"));
    go("/supplies");
  }
  function remove() {
    update((v) => ({ ...v, inventory: v.inventory.filter((i) => i.id !== id) }));
    say(t("Removed"));
    go("/supplies");
  }
  const show = (m: string | undefined) => (tried ? m : undefined);
  const eachLabel = unit === "L" ? t("Litres in one") : unit === "kcal" ? t("Energy in one (kcal)") : t("Usable energy in one (Wh)");
  const eachHint = unit === "kcal" ? t("On the packet. 1 kg of rice is about 3,500 and a 400 g tin of beans about 340.")
    : unit === "Wh" ? t("A 10,000 mAh power bank gives about 22.5.") : undefined;

  return (
    <Screen title={existing ? t("Change item") : t("Add by typing")} backTo="/supplies">
      <form className="stack narrow" onSubmit={(ev) => { ev.preventDefault(); save(); }} noValidate>
        <Choices label={t("What kind of thing is it?")} value={kind} onChange={setKind} options={[
          { value: "water", label: t("Water") }, { value: "food", label: t("Food") }, { value: "power", label: t("Phone power") },
          { value: "light", label: t("Torch or light") }, { value: "medical", label: t("First aid") },
          { value: "sanitation", label: t("Hygiene") }, { value: "other", label: t("Something else") },
        ]} />
        <Field label={t("Name")} error={show(errors.name)}><input value={name} onChange={(ev) => setName(ev.target.value)} maxLength={60} /></Field>
        <div className="row half">
          <Field label={t("How many")} error={show(errors.qty)}><input inputMode="decimal" value={qty} onChange={(ev) => setQty(ev.target.value)} /></Field>
          {unit !== "count" && <Field label={eachLabel} error={show(errors.each)}>
            <input inputMode="decimal" value={each} onChange={(ev) => setEach(ev.target.value)} /></Field>}
        </div>
        {eachHint && <p className="hint">{eachHint}</p>}
        {kind === "water" && (
          <label className="tick"><input type="checkbox" checked={refill} onChange={(ev) => setRefill(ev.target.checked)} />
            {t("I filled it myself, so it needs a refill every {n} months.", { n: pack.refillWaterAfterMonths })}</label>
        )}
        {!refill && (
          <>
            <Field label={t("Date on the label, if there is one")} error={dates.length > 1 && !chosen ? undefined : show(errors.date)}
              hint={chosen && dateText ? t("Read as {date}", { date: longDate(chosen) }) : t("Copy it as printed, such as 03/04/27 or June 2028")}>
              <input value={dateText} onChange={(ev) => setDateText(ev.target.value)} />
            </Field>
            <WhichDate dates={dates} chosen={chosen} onChoose={setDate} />
          </>
        )}
        {vault.containers.length > 0 && (
          <Field label={t("Which box is it in?")}>
            <select value={box} onChange={(ev) => setBox(ev.target.value)}>
              <option value="">{t("No box")}</option>
              {vault.containers.filter((c) => !c.locked).map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
            </select>
          </Field>
        )}
        <Button type="submit">{t("Save")}</Button>
        {existing && <Button kind="outline" onClick={remove}>{t("Remove from my shelf")}</Button>}
        {!existing && <button type="button" className="link" onClick={() => back("/supplies")}>{t("Cancel")}</button>}
      </form>
    </Screen>
  );
}

/** 03/04/27 can be 3 April or 4 March, so the app always asks. */
export function WhichDate({ dates, chosen, onChoose }: { dates: string[]; chosen?: string; onChoose: (d: string) => void }) {
  if (dates.length < 2) return null;
  return (
    <div className="which" role="group" aria-label={t("Which date is it?")}>
      <strong>{t("Which date is it?")}</strong>
      <div className="row half">{dates.map((d) => (
        <button type="button" key={d} aria-pressed={d === chosen} onClick={() => onChoose(d)}>
          {d === chosen && <Icon name="check" size={18} />}{longDate(d)}</button>
      ))}</div>
    </div>
  );
}
