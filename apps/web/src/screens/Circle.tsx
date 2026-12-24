import { countStatuses, statusSms, type HelpRequest, type OfferKind, type Role, type Severity, type BroadcastSource, type Status } from "@nestbrella/circle";
import { broadcastDraft, claimDraft, memberDraft, offerDraft, profileDraft, statusDrafts, type ShareDraft } from "@nestbrella/share";
import { newId } from "@nestbrella/vault";
import { useState } from "react";
import { useApp, useVault } from "../app-state";
import { Button, Call, Choices, Field, Icon, Note, Screen, Sheet } from "../components";
import { offerName, sourceName, statusButton, statusName } from "../format";
import { ago, clock, t } from "../i18n";
import { go } from "../router";
import { ME, samplePlaces } from "../sample";

export function Circle() {
  const vault = useVault();
  const { circle, now, role, setRole, send, say } = useApp();
  const [sharing, setSharing] = useState(false);
  const [seen, setSeen] = useState(vault.sample);

  if (!seen) {
    return (
      <Screen title={t("Circle")}>
        <section className="card stack narrow">
          <h2>{t("Neighbours, if you want")}</h2>
          <p>{t("A circle shows who is OK, who needs water and who can help. It never sees your supplies, medicines or cash.")}</p>
          <p>{t("Real circles aren't open yet. They need encrypted messages between homes, which come next.")}</p>
          <Button onClick={() => setSeen(true)}>{t("Look at a sample circle")}</Button>
          <a href="#/map">{t("See the world community map")}</a>
        </section>
      </Screen>
    );
  }

  const n = countStatuses(circle.households);
  const cells: [number, string][] = [[n.OK + n.CAN_HELP, t("OK")], [n.NEED_WATER, t("Water")], [n.NEED_POWER, t("Power")],
    ...(role === "member" ? [] : [[n.NEED_MEDICAL, t("Medical")] as [number, string]]), [n.NO_REPLY + n.NOT_CONFIRMED, t("No reply")]];
  const claim = (r: HelpRequest, on: boolean) => { send([claimDraft(r.requestId, on)]); say(on ? t("Thank you. Your circle can see you're on it.") : t("You're no longer on it.")); };

  return (
    <Screen title={t("Willow Court")} sub={t("{n} homes in this circle", { n: circle.households.length })}>
      <div className="sample-bar"><span>{t("Sample circle. Nothing is sent, and it starts again after two hours.")}</span>
        <Choices label={t("See it as")} value={role} onChange={(r: Role) => setRole(r)} options={[
          { value: "member", label: t("Member") }, { value: "responder", label: t("Responder") }, { value: "lead", label: t("Lead") }]} /></div>
      <div className="cols">
        <div className="stack">
          {circle.broadcasts.map((b) => (
            <section key={b.broadcastId} className="card dusk">
              <h2>{b.text}</h2>
              <p>{t("From {name}, building lead.", { name: b.from })} {sourceName(b.source)}.</p>
              <strong>{t("Notice ends {time}", { time: clock(b.expiresAt) })}</strong>
            </section>
          ))}
          <section className="card counts">{cells.map(([count, label]) => <div key={label}><strong>{count}</strong><span className="muted">{label}</span></div>)}</section>
          <Button onClick={() => setSharing(true)}>{t("Update my status")}</Button>
          <div className="row links">
            <a href="#/sharing">{t("What your circle sees")}</a>
            <a href="#/around?side=outside">{t("Look around outside")}</a>
            <a href="#/map">{t("World community map")}</a>
            {role === "lead" && <a href="#/circle/lead">{t("Lead desk")}</a>}
          </div>
        </div>
        <div className="stack">
          <section>
            <h2>{t("Who needs a hand")}</h2>
            {circle.requests.length === 0 && <p className="muted">{t("Nobody right now.")}</p>}
            {circle.requests.map((r) => {
              const mine = r.helpers.includes(ME.household);
              const own = r.householdId === ME.household;
              return (
                <div className="line" key={r.requestId}>
                  <span>
                    <strong className={r.status === "NEED_MEDICAL" ? "signal-text" : ""}>{r.who} {statusName(r.status)}</strong>
                    {r.note && <span>{r.note}</span>}
                    <span className="muted">{ago(r.at, now)}{r.helpers.length > 0 && ` · ${r.helpers.length === 1 ? t("1 home is on this") : t("{n} homes are on this", { n: r.helpers.length })}`}</span>
                  </span>
                  {own ? <span className="muted">{t("That's you")}</span>
                    : <Button kind="dusk" onClick={() => claim(r, !mine)}>{mine ? t("I'm on it") : r.helpers.length ? t("Join in") : t("I can help")}</Button>}
                </div>
              );
            })}
          </section>
          <Offers />
          {circle.rallies.length > 0 && <section><h2>{t("Shared meeting places")}</h2>
            {circle.rallies.map((r) => <div className="line" key={r.rallyId}><strong>{r.label}</strong></div>)}</section>}
        </div>
      </div>
      {sharing && <StatusSheet onClose={() => setSharing(false)} />}
    </Screen>
  );
}

const OFFERS: OfferKind[] = ["charging", "water", "fridge", "transport", "first_aid", "nurse", "electrical_solar", "mechanic", "other"];

function Offers() {
  const { circle, send, say } = useApp();
  const [adding, setAdding] = useState(false);
  const [kind, setKind] = useState<OfferKind>("charging");
  const [note, setNote] = useState("");
  return (
    <section>
      <h2>{t("Who can help")}</h2>
      {circle.offers.map((o) => (
        <div className="line" key={o.offerId}>
          <span><strong>{offerName(o.kind)}</strong><span className="muted">{o.who}{o.note && ` · ${o.note}`}</span></span>
          {o.householdId === ME.household &&
            <button type="button" className="link" onClick={() => { send([offerDraft(o.offerId, o.kind, o.note, false)]); say(t("Offer removed")); }}>{t("Remove")}</button>}
        </div>
      ))}
      <p className="hint">{t("People describe their own skills. Nestbrella doesn't check them.")}</p>
      <Button kind="outline" onClick={() => setAdding(true)}>{t("Offer something")}</Button>
      {adding && (
        <Sheet title={t("What can you offer?")} onClose={() => setAdding(false)}>
          <Choices label={t("Kind of help")} value={kind} onChange={setKind} options={OFFERS.map((k) => ({ value: k, label: offerName(k) }))} />
          <Field label={t("Anything to add?")} hint={t("Don't mention how much you have at home.")}><input value={note} maxLength={140} onChange={(e) => setNote(e.target.value)} /></Field>
          <WillSend drafts={[offerDraft("new", kind, note)]} />
          <Button onClick={() => { send([offerDraft(newId(), kind, note)]); setAdding(false); setNote(""); say(t("Your circle can see your offer")); }}>{t("Share with my circle")}</Button>
        </Sheet>
      )}
    </section>
  );
}

/** Puts the share gate's preview in plain words, so nothing leaves without being shown first. */
function WillSend({ drafts }: { drafts: ShareDraft[] }) {
  return (
    <div className="working">
      <strong>{t("This is all that is shared")}</strong>
      {drafts.map((d, i) => {
        const b = d.body;
        const what = b.t === "status" ? [statusButton(b.status), b.note, b.place && t("your place, for 12 hours")]
          : b.t === "offer" ? [offerName(b.kind), b.note] : b.t === "broadcast" ? [b.text, sourceName(b.source)] : d.preview;
        return <p key={i}>{d.audience === "responders" ? t("To leads and responders only:") : t("To everyone in the circle:")} {what.filter(Boolean).join(" · ")}</p>;
      })}
    </div>
  );
}

const STATUSES: Status[] = ["OK", "CAN_HELP", "NEED_WATER", "NEED_POWER", "NEED_MEDICAL"];

export function StatusSheet({ initial, onClose }: { initial?: Status; onClose: () => void }) {
  const { send, say } = useApp();
  const vault = useVault();
  const [status, setStatus] = useState<Status | undefined>(initial);
  const [note, setNote] = useState("");
  const [place, setPlace] = useState("");
  const [at] = useState(() => Date.now());
  const need = status?.startsWith("NEED");
  const drafts = status ? statusDrafts(status, at, { note, place: need ? samplePlaces.find((p) => p.label === place)?.place : undefined }) : [];
  const time = new Date(at).toTimeString().slice(0, 5);
  return (
    <Sheet title={t("How are you?")} onClose={onClose}>
      <Choices label={t("Your status")} value={status} onChange={setStatus} options={STATUSES.map((s) => ({ value: s, label: statusButton(s) }))} />
      {status === "NEED_MEDICAL" && (
        <div className="card signal">
          <strong>{t("Call your emergency number first")}</strong>
          {vault.emergencyNumber ? <Call number={vault.emergencyNumber}>{vault.emergencyNumber}</Call> : <a href="#/plan/number">{t("Add your emergency number")}</a>}
          <span>{t("Your circle doesn't replace emergency services.")}</span>
        </div>
      )}
      {status && <Field label={t("Add a short note, if it helps")}><input value={note} maxLength={140} onChange={(e) => setNote(e.target.value)} /></Field>}
      {need && (
        <Choices label={t("Add a place? Only leads and responders see it.")} value={place} onChange={setPlace}
          options={[{ value: "", label: t("No place") }, ...samplePlaces.map((p) => ({ value: p.label, label: t(p.label) }))]} />
      )}
      {status && <WillSend drafts={drafts} />}
      <Button disabled={!status} onClick={() => { send(drafts); say(t("Shared with your circle")); onClose(); }}>{t("Share")}</Button>
      {status && status !== "NEED_MEDICAL" && (
        <a className="center" href={`sms:?&body=${encodeURIComponent(statusSms(ownUnit, status, vault.household.people.length, time))}`}>{t("No internet? Send it as a text")}</a>
      )}
    </Sheet>
  );
}
const ownUnit = "Flat 12";

export function Sharing() {
  const { circle, now, myEvents } = useApp();
  const me = circle.households.find((h) => h.householdId === ME.household);
  const offers = circle.offers.filter((o) => o.householdId === ME.household);
  const claims = new Map(myEvents.flatMap((e) => (e.body.t === "claim" ? [[e.body.requestId, e.body.active] as const] : [])));
  const helping = circle.requests.filter((r) => claims.get(r.requestId));
  const shared: [string, string][] = [
    [t("Your name and flat"), [me?.displayName, me?.unitLabel].filter(Boolean).join(", ")],
    [t("Your status"), me?.at ? `${statusName(me.shown)}, ${ago(me.at, now)}${me.note ? ` · ${me.note}` : ""}` : t("Nothing yet")],
    ...offers.map((o): [string, string] => [t("An offer"), o.note || offerName(o.kind)]),
    ...helping.map((r): [string, string] => [t("You're helping"), r.who]),
  ];
  const kept = [t("Supplies and amounts"), t("Medicines and IDs"), t("Cash and meeting points"), t("Who lives with you"), t("People you call")];
  return (
    <Screen title={t("What your circle sees")} backTo="/circle">
      <div className="cols even">
        <section className="card"><h2>{t("Shared, because you chose to")}</h2>
          {shared.map(([a, b], i) => <div className="line start" key={i}><Icon name="check" /><span><strong>{a}</strong><span className="muted">{b}</span></span></div>)}</section>
        <section className="card night"><h2>{t("Stays on this device")}</h2>
          {kept.map((k) => <div className="line start" key={k}><Icon name="lock" /><span><strong>{k}</strong><span className="muted">{t("Never sent")}</span></span></div>)}</section>
      </div>
      <p className="muted">{t("This is the sample circle. Nothing has left your device.")}</p>
    </Screen>
  );
}

const HOURS = ["3", "12", "24", "72"] as const;

export function LeadDesk() {
  const { circle, role, send, say } = useApp();
  const [text, setText] = useState("");
  const [severity, setSeverity] = useState<Severity>("info");
  const [source, setSource] = useState<BroadcastSource>();
  const [hours, setHours] = useState<(typeof HOURS)[number]>("12");
  const [removing, setRemoving] = useState<string>();
  if (role !== "lead") {
    return <Screen title={t("Lead desk")} backTo="/circle"><p>{t("Only leads can use this. Switch to Lead on the circle page to try it.")}</p>
      <Button onClick={() => go("/circle")}>{t("Go to the circle")}</Button></Screen>;
  }
  const joiner = { device: "d15", household: "h15" };
  const joined = circle.roles.has(joiner.device);
  const target = circle.households.find((h) => h.householdId === removing);
  function post() {
    send([broadcastDraft(newId(), { severity, text, source: source!, at: Date.now(), lastsMs: Number(hours) * 3_600_000 })]);
    setText(""); setSource(undefined);
    say(t("Notice posted"));
    go("/circle");
  }
  return (
    <Screen title={t("Lead desk")} backTo="/circle" sub={t("Sample circle. Nothing is sent.")}>
      <div className="cols even">
        <section className="card stack">
          <h2>{t("Post a notice")}</h2>
          <Field label={t("What should everyone know?")} hint={t("{n} of 200 letters", { n: text.length })}><textarea rows={3} maxLength={200} value={text} onChange={(e) => setText(e.target.value)} /></Field>
          <Choices label={t("How do you know?")} value={source} onChange={setSource} options={(["official", "seen_by_lead", "unconfirmed"] as const).map((s) => ({ value: s, label: sourceName(s) }))} />
          <Choices label={t("How important is it?")} value={severity} onChange={setSeverity} options={[{ value: "info", label: t("Good to know") }, { value: "act", label: t("Do something") }, { value: "urgent", label: t("Urgent") }]} />
          <Choices label={t("When does it end?")} value={hours} onChange={setHours} options={HOURS.map((h) => ({ value: h, label: t("{n} hours", { n: Number(h) }) }))} />
          <Button disabled={!text.trim() || !source} onClick={post}>{t("Post to {n} homes", { n: circle.households.length })}</Button>
        </section>
        <section className="card">
          <h2>{t("Waiting to join")}</h2>
          {joined ? <p className="muted">{t("Nobody is waiting.")}</p> : (
            <div className="stack">
              <p><strong>{t("Flat 15")}</strong><br />{t("Ask them for the code on their screen. Approve only if it is 482 913.")}</p>
              <Button onClick={() => {
                send([memberDraft("add", joiner.device, joiner.household, "member")]);
                send([profileDraft("Flat 15", "Flat 15")], joiner.device);
                say(t("Flat 15 is in the circle"));
              }}>{t("The code matches. Let them in")}</Button>
            </div>
          )}
          <h2>{t("Homes")}</h2>
          <div className="scroll">{circle.households.map((h) => (
            <div className="line" key={h.householdId}><span><strong>{h.unitLabel ?? h.displayName}</strong><span className="muted">{statusName(h.shown)}</span></span>
              {h.householdId !== ME.household && <button type="button" className="link" aria-label={t("Remove {what}", { what: h.unitLabel ?? h.displayName })} onClick={() => setRemoving(h.householdId)}>{t("Remove")}</button>}</div>
          ))}</div>
        </section>
      </div>
      {target && (
        <Sheet title={t("Remove {what}?", { what: target.unitLabel ?? target.displayName })} onClose={() => setRemoving(undefined)}>
          <p>{t("They won't see anything new. They keep what they have already seen.")}</p>
          <Note icon="eye">{t("Everyone in the circle can see that a lead removed them.")}</Note>
          <div className="row"><Button kind="outline" onClick={() => setRemoving(undefined)}>{t("Cancel")}</Button>
            <Button onClick={() => {
              send([...circle.roles].filter(([, m]) => m.householdId === target.householdId).map(([device]) => memberDraft("remove", device, target.householdId)));
              setRemoving(undefined);
            }}>{t("Remove")}</Button></div>
        </Sheet>
      )}
    </Screen>
  );
}
