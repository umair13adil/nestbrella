import { newId, type PersonalVault, type Shutoff } from "@nestbrella/vault";
import { useState, type FormEvent, type ReactNode } from "react";
import { useApp, useVault } from "../app-state";
import { Button, Call, Choices, Field, Icon, Note, Screen } from "../components";
import { guides } from "../content";
import { longDate, t } from "../i18n";
import { go } from "../router";

export const shutoffName = (k: Shutoff["kind"]) => ({ water: t("Water"), power: t("Power"), gas: t("Gas") })[k];
const value = (e: FormEvent<HTMLFormElement>, name: string) => String(new FormData(e.currentTarget).get(name) ?? "").trim();

export function Plan({ part }: { part?: string }) {
  const vault = useVault();
  const { update, say } = useApp();
  const [open, setOpen] = useState(part ?? "");
  const done = (change: (v: PersonalVault) => PersonalVault) => { update(change); say(t("Saved")); setOpen(""); };
  const section = (id: string, title: string, list: ReactNode, form: ReactNode, add: string) => (
    <section className="card" id={id}>
      <h2>{title}</h2>
      {list}
      {open === id ? form : <Button kind="outline" onClick={() => setOpen(id)}>{add}</Button>}
    </section>
  );
  const removable = (key: string, main: string, sub: string, remove: () => void, phone?: string) => (
    <div className="line" key={key}>
      <span><strong>{main}</strong><span className="muted">{phone ? <Call number={phone}>{sub}</Call> : sub}</span></span>
      <button type="button" className="link" aria-label={t("Remove {what}", { what: main })} onClick={remove}>{t("Remove")}</button>
    </div>
  );

  return (
    <Screen title={t("Our plan")} sub={t("It stays on this device. Print a copy for when phones are off.")}
      action={<Button kind="outline" onClick={() => go("/print")}>{t("Print")}</Button>}>
      <div className="cols even">
        {section("number", t("Emergency number"),
          vault.emergencyNumber
            ? <p className="big signal-text">{vault.emergencyNumber}</p>
            : <p className="muted">{t("Not saved yet. The app never guesses it.")}</p>,
          <form className="stack" onSubmit={(e) => { e.preventDefault(); const n = value(e, "n"); done((v) => ({ ...v, emergencyNumber: n })); }}>
            <Field label={t("Your local emergency number")}><input name="n" type="tel" defaultValue={vault.emergencyNumber} autoFocus /></Field>
            <Button type="submit">{t("Save")}</Button></form>,
          vault.emergencyNumber ? t("Change") : t("Add the number"))}
        {section("contacts", t("People to call"),
          vault.contacts.map((c) => removable(c.id, c.name, `${c.phone}${c.outOfArea ? ` · ${t("another town")}` : ""}`,
            () => done((v) => ({ ...v, contacts: v.contacts.filter((x) => x.id !== c.id) })), c.phone)),
          <form className="stack" onSubmit={(e) => {
            e.preventDefault();
            const c = { id: newId(), name: value(e, "name"), phone: value(e, "phone"), outOfArea: value(e, "far") === "on" };
            if (c.name && c.phone) done((v) => ({ ...v, contacts: [...v.contacts, c] }));
          }}>
            <Field label={t("Name")}><input name="name" required maxLength={40} autoFocus /></Field>
            <Field label={t("Phone number")}><input name="phone" type="tel" required maxLength={30} /></Field>
            <label className="tick"><input type="checkbox" name="far" defaultChecked={!vault.contacts.some((c) => c.outOfArea)} />{t("Lives in another town")}</label>
            <Button type="submit">{t("Save")}</Button></form>,
          t("Add a person"))}
        {section("meet", t("Where we meet"),
          vault.rallyPoints.map((r) => removable(r.id, r.label, r.directions,
            () => done((v) => ({ ...v, rallyPoints: v.rallyPoints.filter((x) => x.id !== r.id) })))),
          <form className="stack" onSubmit={(e) => {
            e.preventDefault();
            const r = { id: newId(), label: value(e, "label"), directions: value(e, "how") };
            if (r.label) done((v) => ({ ...v, rallyPoints: [...v.rallyPoints, r] }));
          }}>
            <Field label={t("Place")}><input name="label" required maxLength={60} autoFocus /></Field>
            <Field label={t("How to find it")}><input name="how" maxLength={120} /></Field>
            <Button type="submit">{t("Save")}</Button></form>,
          t("Add a place"))}
        {section("shutoffs", t("Shut-offs at home"),
          vault.shutoffs.map((s) => removable(s.kind, shutoffName(s.kind), s.where,
            () => done((v) => ({ ...v, shutoffs: v.shutoffs.filter((x) => x.kind !== s.kind) })))),
          <ShutoffForm save={(s) => done((v) => ({ ...v, shutoffs: [...v.shutoffs.filter((x) => x.kind !== s.kind), s] }))} />,
          t("Add a shut-off"))}
        <section className="card">
          <h2>{t("Medicines, IDs and cash")}</h2>
          <p>{t("These need an encrypted, locked place on your device. That isn't built yet, so the app doesn't accept them.")}</p>
          <Note>{t("Keep paper copies somewhere dry until then.")}</Note>
        </section>
        <section className="card" id="guides">
          <h2>{t("Short guides")}</h2>
          {guides.map((g) => <a className="line" key={g.id} href={`#/guides/${g.id}`}><span><strong>{t(g.title)}</strong><span className="muted">{t(g.summary)}</span></span></a>)}
        </section>
      </div>
    </Screen>
  );
}

function ShutoffForm({ save }: { save: (s: Shutoff) => void }) {
  const [kind, setKind] = useState<Shutoff["kind"]>("water");
  return (
    <form className="stack" onSubmit={(e) => { e.preventDefault(); const where = value(e, "where"); if (where) save({ kind, where }); }}>
      <Choices label={t("Which one?")} value={kind} onChange={setKind}
        options={(["water", "power", "gas"] as const).map((k) => ({ value: k, label: shutoffName(k) }))} />
      <Field label={t("Where is it, and which way does it turn?")}><input name="where" required maxLength={120} /></Field>
      <Button type="submit">{t("Save")}</Button>
    </form>
  );
}

export function GuideScreen({ id }: { id?: string }) {
  const guide = guides.find((g) => g.id === id);
  if (!guide) return <Screen title={t("Not found")} backTo="/plan"><p>{t("There is no guide here.")}</p></Screen>;
  return (
    <Screen title={t(guide.title)} sub={t(guide.summary)} backTo="/plan">
      <article className="narrow stack">
        {!guide.reviewed && <Note icon="eye">{t("Draft. Written from the sources below, and not yet checked by an expert.")}</Note>}
        {guide.sections.map((s) => (
          <section key={s.title}><h2>{t(s.title)}</h2><ul className="points">{s.points.map((p) => <li key={p}>{t(p)}</li>)}</ul></section>
        ))}
        <section><h2>{t("Sources")}</h2>
          <ul className="points">{guide.sources.map((s) => <li key={s.url}><a href={s.url} target="_blank" rel="noreferrer">{s.title}</a></li>)}</ul>
          <p className="muted">{t("Read on {date}. Local advice for your area comes first.", { date: longDate(guide.checkedOn) })}</p></section>
      </article>
    </Screen>
  );
}

export function PrintPack() {
  const vault = useVault();
  const { today, update } = useApp();
  const line = "________________";
  function print() {
    update((v) => ({ ...v, printedOn: today }));
    window.print();
  }
  return (
    <Screen title={t("Print your plan")} backTo="/plan" sub={t("One page for the fridge and a card for each wallet. You can also save it as a PDF.")}>
      <Button className="no-print" onClick={print}>{t("Print or save as PDF")}</Button>
      <div className="paper">
        <h2>{t("Our household plan")}</h2>
        <p>{t("Printed {date}", { date: longDate(today) })}</p>
        <p className="paper-number">{t("Emergency number")}: <strong>{vault.emergencyNumber || line}</strong></p>
        <h3>{t("People to call")}</h3>
        <table><tbody>{(vault.contacts.length ? vault.contacts : [{ id: "x", name: line, phone: line, outOfArea: false }]).map((c) => (
          <tr key={c.id}><th scope="row">{c.name}</th><td>{c.phone}</td><td>{c.outOfArea ? t("another town") : ""}</td></tr>))}</tbody></table>
        <h3>{t("Where we meet")}</h3>
        <ol>{(vault.rallyPoints.length ? vault.rallyPoints : [{ id: "x", label: line, directions: "" }]).map((r) => <li key={r.id}><strong>{r.label}</strong>. {r.directions}</li>)}</ol>
        <h3>{t("Shut-offs at home")}</h3>
        <ul>{(["water", "power", "gas"] as const).map((k) => <li key={k}><strong>{shutoffName(k)}</strong>: {vault.shutoffs.find((s) => s.kind === k)?.where ?? line}</li>)}</ul>
        <h3>{t("First steps")}</h3>
        <ul><li>{t("Check that everyone is all right.")}</li><li>{t("Use a torch, not candles.")}</li><li>{t("Keep the fridge and freezer closed.")}</li><li>{t("Send texts and save calls for emergencies.")}</li></ul>
        <div className="wallet">
          <strong>{t("Wallet card")}</strong>
          <span>{t("Emergency number")}: {vault.emergencyNumber || line}</span>
          {vault.contacts.slice(0, 2).map((c) => <span key={c.id}>{c.name}: {c.phone}</span>)}
          <span>{t("Meet at")}: {vault.rallyPoints[0]?.label ?? line}</span>
        </div>
      </div>
      <p className="muted no-print"><Icon name="lock" size={18} /> {t("Anyone who finds a printed copy can read it. It leaves out your supplies and who lives here.")}</p>
    </Screen>
  );
}
