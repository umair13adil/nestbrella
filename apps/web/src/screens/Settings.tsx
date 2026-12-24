import { BackupError, parseBackup } from "@nestbrella/vault";
import { expiringItems } from "@nestbrella/engine";
import { useEffect, useState } from "react";
import { useApp, useVault } from "../app-state";
import { Button, Choices, Note, Screen, Sheet } from "../components";
import { pack } from "../content";
import { t } from "../i18n";
import { go } from "../router";

export function download(name: string, type: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** Calendar entries say only "check your supplies", because calendars often sync to other companies. */
export function reminderFile(dates: string[]): string {
  const day = (d: string) => d.replaceAll("-", "");
  const events = [...new Set(dates)].flatMap((d) => [
    "BEGIN:VEVENT", `UID:${day(d)}@nestbrella`, `DTSTAMP:${day(d)}T000000Z`, `DTSTART;VALUE=DATE:${day(d)}`,
    `SUMMARY:${t("Nestbrella: check your supplies")}`, "END:VEVENT"]);
  return ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Nestbrella//EN", ...events, "END:VCALENDAR", ""].join("\r\n");
}

export function Settings() {
  const app = useApp();
  const vault = useVault();
  const [ask, setAsk] = useState<"erase" | "sample" | "own" | "backup">();
  const [kept, setKept] = useState<boolean>();
  useEffect(() => { void navigator.storage?.persisted?.().then(setKept); }, []);
  const dates = expiringItems(vault.inventory, { ...pack, expiringWithinDays: 3650 }, app.today)
    .filter((d) => d.daysLeft >= 0).map((d) => d.item.expires!);

  async function restore(file: File | undefined) {
    if (!file) return;
    try {
      app.replaceVault(parseBackup(await file.text()));
      app.say(t("Backup restored"));
      go("/");
    } catch (e) {
      app.say(e instanceof BackupError ? t("That file isn't a Nestbrella backup. Nothing was changed.") : t("The file could not be read. Nothing was changed."));
    }
  }
  const questions = {
    erase: { title: t("Erase everything on this device?"), text: t("Your supplies, plan and contacts are deleted. This can't be undone."), yes: t("Erase"),
      run: () => { void app.eraseEverything(); go("/"); } },
    sample: { title: t("Switch to the sample home?"), text: t("It replaces what you entered. Save a backup first if you want to keep it."), yes: t("Switch"),
      run: () => { app.startSample(); go("/"); } },
    own: { title: t("Set up your own home?"), text: t("The sample data is removed and you start with four short questions."), yes: t("Start"),
      run: () => { app.startOwn(); go("/setup"); } },
    backup: { title: t("Save a readable backup?"), text: t("The file is not encrypted. Anyone who opens it can read your supplies, contacts and meeting places."), yes: t("Save the file"),
      run: () => download("nestbrella-backup.json", "application/json", JSON.stringify(vault, null, 2)) },
  };
  const q = ask && questions[ask];

  return (
    <Screen title={t("Settings")} backTo="/">
      <div className="cols even">
        <section className="card">
          <Choices label={t("How many days do you want to cover?")} value={String(vault.household.targetDays)}
            onChange={(d) => app.update((v) => ({ ...v, household: { ...v.household, targetDays: Number(d) } }))}
            options={["3", "7", "14"].map((d) => ({ value: d, label: t("{n} days", { n: Number(d) }) }))} />
          <p className="hint">{t("Three days is the usual starting point. Two weeks is the longer goal.")}</p>
        </section>
        <section className="card stack">
          <h2>{t("Reminders")}</h2>
          <p>{t("Add your refill and use-by dates to your own calendar. The entries say only “check your supplies”.")}</p>
          <Button kind="outline" disabled={dates.length === 0} onClick={() => download("nestbrella-reminders.ics", "text/calendar", reminderFile(dates))}>{t("Download calendar file")}</Button>
        </section>
        <section className="card stack">
          <h2>{t("Your data")}</h2>
          <Note>{t("Everything stays in this browser. It is not encrypted yet, so anyone who can use this device can read it.")}</Note>
          {kept === false && <><p>{t("Your browser may clear this data if you don't open the app for a while.")}</p>
            <Button kind="outline" onClick={async () => { const ok = await navigator.storage.persist(); setKept(ok); app.say(ok ? t("The browser will keep it") : t("The browser said no. Installing the app or saving a backup helps.")); }}>{t("Ask the browser to keep it")}</Button></>}
          {kept && <p>{t("Your browser has agreed to keep this data.")}</p>}
          <Button kind="outline" onClick={() => setAsk("backup")}>{t("Save a backup")}</Button>
          <label className="btn outline">{t("Restore a backup")}
            <input type="file" accept="application/json,.json" className="visually-hidden" onChange={(e) => { void restore(e.target.files?.[0]); e.target.value = ""; }} /></label>
          {vault.sample
            ? <Button kind="outline" onClick={() => setAsk("own")}>{t("Set up my own home")}</Button>
            : <Button kind="outline" onClick={() => setAsk("sample")}>{t("Switch to the sample home")}</Button>}
          <Button kind="outline" onClick={() => setAsk("erase")}>{t("Erase everything")}</Button>
        </section>
        <section className="card stack">
          <h2>{t("About")}</h2>
          <p>{t("Nestbrella is a planning aid. It is not an emergency service, an official alert channel or medical advice.")}</p>
          <p>{t("It has no account, no ads and no tracking. The page loads from GitHub, which can see your internet address when you visit, like any website.")}</p>
          <p><a href="https://github.com/umair13adil/nestbrella" target="_blank" rel="noreferrer">{t("Read the code on GitHub")}</a></p>
        </section>
      </div>
      {q && (
        <Sheet title={q.title} onClose={() => setAsk(undefined)}>
          <p>{q.text}</p>
          <div className="row"><Button kind="outline" onClick={() => setAsk(undefined)}>{t("Cancel")}</Button>
            <Button onClick={() => { setAsk(undefined); q.run(); }}>{q.yes}</Button></div>
        </Sheet>
      )}
    </Screen>
  );
}
