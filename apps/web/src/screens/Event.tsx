import type { Status } from "@nestbrella/circle";
import { statusDrafts } from "@nestbrella/share";
import { useEffect, useState } from "react";
import { useApp, useVault } from "../app-state";
import { Call, Icon, type IconName } from "../components";
import { statusButton } from "../format";
import { t } from "../i18n";
import { go } from "../router";
import { ME } from "../sample";
import { StatusSheet } from "./Circle";

type Kind = "power" | "water" | "phones" | "leave";
const TITLE: Record<Kind, string> = { power: "Power is out", water: "Water is off", phones: "Phones are down", leave: "Time to leave" };
const ICON: Record<Status, IconName> = { OK: "check", CAN_HELP: "circle", NEED_WATER: "water", NEED_POWER: "power", NEED_MEDICAL: "plus" };

export function EventMode() {
  const vault = useVault();
  const { circle, send, say } = useApp();
  const [kind, setKind] = useState<Kind>("power");
  const [asking, setAsking] = useState<Status>();
  useEffect(() => {
    document.title = `${t(TITLE[kind])} · Nestbrella`;
    document.body.classList.add("event-body");
    return () => document.body.classList.remove("event-body");
  }, [kind]);

  const light = vault.inventory.find((i) => i.light);
  const box = vault.containers.find((c) => c.id === light?.containerId)?.label;
  const meet = vault.rallyPoints[0];
  const far = vault.contacts.find((c) => c.outOfArea) ?? vault.contacts[0];
  const water = vault.shutoffs.find((s) => s.kind === "water")?.where;
  const torch = box ? t("The torch is in: {box}", { box }) : light ? t("Get the torch") : undefined;
  const meetLine = meet && t("Meet at: {place}", { place: meet.label });
  const call = far && (kind === "phones" ? t("Text {name}. Keep trying, it may get through later", { name: far.name }) : t("Text {name} that you're OK", { name: far.name }));
  const steps = ({
    power: [torch, t("Keep the fridge and freezer closed"), t("Unplug things that heat up"), meetLine, call],
    water: [t("Use your stored water for drinking first"), water && t("Close the water valve: {where}", { where: water }), t("Turn taps off so nothing floods later"), call],
    phones: [t("Save battery: turn on low power"), call, meetLine, t("Listen to a battery radio for news")],
    leave: [t("Take the go bag, medicines and papers"), torch, meetLine, call, t("Lock up, and tell a neighbour you've left")],
  }[kind]).filter((s): s is string => Boolean(s));
  const current = circle.households.find((h) => h.householdId === ME.household)?.shown;

  function tell(s: Status) {
    if (s === "NEED_MEDICAL") return setAsking(s);
    send(statusDrafts(s, Date.now()));
    say(t("Shared: {status}", { status: statusButton(s) }));
  }
  return (
    <main className="event">
      <div className="row between"><h1>{t(TITLE[kind])}</h1><button type="button" className="link" onClick={() => go("/")}>{t("Close")}</button></div>
      <div className="chips" role="group" aria-label={t("What is happening?")}>
        {(["power", "water", "phones", "leave"] as const).map((k) => <button type="button" key={k} aria-pressed={k === kind} onClick={() => setKind(k)}>
          {({ power: t("Power"), water: t("Water"), phones: t("Phones"), leave: t("Leaving") })[k]}</button>)}
      </div>
      {vault.emergencyNumber
        ? <Call className="call" number={vault.emergencyNumber}><Icon name="phone" size={32} /><span><strong>{t("Call emergency number")}</strong><span>{vault.emergencyNumber}{vault.sample && ` · ${t("sample number")}`}</span></span></Call>
        : <a className="call" href="#/plan/number"><Icon name="phone" size={32} /><span><strong>{t("Add your emergency number")}</strong><span>{t("Not saved yet")}</span></span></a>}
      <div className="event-cols">
        <section><h2>{t("Your plan")}</h2><ol className="steps">{steps.map((s) => <li key={s}>{s}</li>)}</ol></section>
        {vault.sample && (
          <section><h2>{t("Tell your circle")}</h2>
            <div className="tell">{(["OK", "CAN_HELP", "NEED_WATER", "NEED_POWER", "NEED_MEDICAL"] as const).map((s) => (
              <button type="button" key={s} aria-pressed={current === s} onClick={() => tell(s)}><Icon name={ICON[s]} size={26} />{statusButton(s)}</button>))}</div>
            <p>{t("Sample circle. Nothing leaves this device.")}</p>
          </section>
        )}
      </div>
      {asking && <StatusSheet initial={asking} onClose={() => setAsking(undefined)} />}
    </main>
  );
}
