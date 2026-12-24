import { addMonths, daysBetween, expiringItems, type Task } from "@nestbrella/engine";
import { newId } from "@nestbrella/vault";
import { useState } from "react";
import { useApp, useVault } from "../app-state";
import { Button, Icon, Logo, Screen, Sheet, Windows } from "../components";
import { pack } from "../content";
import { daysText, itemAmount, needName, taskEffect, taskRoute, taskTitle, taskWhy } from "../format";
import { t, until } from "../i18n";
import { go } from "../router";

export function Today() {
  const { covers, open, week, today, now, circle, update, say } = useApp();
  const vault = useVault();
  const [why, setWhy] = useState<Task>();
  const people = vault.household.people.length;
  const doneThisWeek = vault.taskLog.filter((l) => daysBetween(l.doneOn, today) < 7);
  const dated = expiringItems(vault.inventory, pack, today);
  const notice = vault.sample ? circle.broadcasts[0] : undefined;

  function waterDone(task: Task) {
    const itemId = newId();
    update((v) => ({
      ...v,
      inventory: [...v.inventory, {
        id: itemId, need: "water", name: t("Water bottles, 5 L"), qty: task.supply!.steps, each: 5, unit: "L",
        expires: addMonths(today, pack.refillWaterAfterMonths), refill: true, enteredBy: "manual",
        containerId: v.containers.find((c) => c.label === t("Water"))?.id,
      }],
      taskLog: [...v.taskLog, { taskId: task.id, doneOn: today, itemId }],
    }));
    say(t("Done. Refill it in {n} months.", { n: pack.refillWaterAfterMonths }));
  }
  function undoLast() {
    say("");
    update((v) => {
      const last = v.taskLog.at(-1);
      return { ...v, taskLog: v.taskLog.slice(0, -1), inventory: v.inventory.filter((i) => i.id !== last?.itemId) };
    });
  }
  const action = (task: Task) => task.id === "water"
    ? <Button kind="lamp" onClick={() => waterDone(task)}>{t("Mark as done")}</Button>
    : <Button kind="lamp" onClick={() => go(taskRoute[task.id] ?? "/plan")}>{task.supply ? t("Add what I got") : t("Start")}</Button>;

  const [first, ...rest] = week;
  const title = doneThisWeek.length ? t("Done for this week")
    : week.length === 0 ? t("Nothing to do today") : week.length === 1 ? t("One job this week") : t("{n} small jobs this week", { n: week.length });

  return (
    <Screen title={title} action={
      <div className="row tight">
        <button type="button" className="icon-btn" aria-label={t("Settings")} onClick={() => go("/settings")}><Icon name="gear" /></button>
      </div>}>
      <div className="cols">
        <div className="stack">
          {doneThisWeek.length > 0 && (
            <div className="row between"><p>{t("Want to do one more? It can also wait until next week.")}</p>
              {doneThisWeek.at(-1)?.itemId && <button type="button" className="link" onClick={undoLast}>{t("Undo")}</button>}</div>
          )}
          {first ? (
            <section className="card night">
              <div className="row between top"><h2>{taskTitle(first)}</h2><Logo /></div>
              <p>{taskEffect(first, people, vault.household.targetDays)}</p>
              {action(first)}
              <button type="button" className="link" onClick={() => setWhy(first)}>{t("Why this one?")}</button>
            </section>
          ) : (
            <section className="card night"><h2>{t("Every gap on your list is closed")}</h2>
              <p>{t("We'll bring back a job when something needs refilling or replacing.")}</p></section>
          )}
          {!doneThisWeek.length && rest.map((task) => (
            <section className="card slim" key={task.id}>
              <div><strong>{taskTitle(task)}</strong><span className="muted">{taskEffect(task, people, vault.household.targetDays)}</span></div>
              {action(task)}
            </section>
          ))}
          <button type="button" className="card slim night-line" onClick={() => go("/event")}>
            <Icon name="moon" /><span><strong>{t("Is something happening now?")}</strong><span className="muted">{t("Open the simple, dark screen")}</span></span>
          </button>
        </div>
        <div className="stack">
          <section>
            <h2>{t("Your days of cover")}</h2>
            {covers.map((c) => (
              <a className="line" key={c.need} href={`#/supplies?need=${c.need}`}>
                <span><strong>{needName(c.need)}</strong><span className="muted">{daysText(c.days, c.targetDays)}</span></span>
                <Windows days={c.days} target={c.targetDays} />
              </a>
            ))}
          </section>
          {dated.length > 0 && (
            <section>
              <h2>{t("Use or replace soon")}</h2>
              {dated.map(({ item, daysLeft }) => (
                <a className="line" key={item.id} href={`#/supplies/edit/${item.id}`}>
                  <span><strong>{item.name}</strong><span className="muted">{item.refill ? t("Refill {when}", { when: until(daysLeft) }) : until(daysLeft)}</span></span>
                  <span>{itemAmount(item)}</span>
                </a>
              ))}
            </section>
          )}
          {notice && notice.expiresAt > now && (
            <a className="card dusk" href="#/circle"><strong>{notice.text}</strong><span>{t("From your circle")}</span></a>
          )}
        </div>
      </div>
      {why && (
        <Sheet title={t("Why this one?")} onClose={() => setWhy(undefined)}>
          <p>{taskWhy(why)}</p>
          {why.supply && why.rule.kind === "supply" && <WhySource need={why.rule.need} />}
          <p className="muted">{t("Jobs are sorted by what matters most for safety, then by your biggest gap, then by the least time and cost. There are {n} on your list.", { n: open.length })}</p>
          <Button onClick={() => setWhy(undefined)}>{t("Close")}</Button>
        </Sheet>
      )}
    </Screen>
  );
}

function WhySource({ need }: { need: string }) {
  const source = pack.rates.find((r) => r.need === need)!.source;
  return (
    <p className="working"><strong>{t("Where the number comes from")}</strong><br />{t(source.says)}<br />
      {source.url ? <a href={source.url} target="_blank" rel="noreferrer">{source.title}</a> : source.title}</p>
  );
}
