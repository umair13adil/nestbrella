import type { Place } from "@nestbrella/circle";
import { coverFor } from "@nestbrella/engine";
import type { PersonalVault, StorageContainer } from "@nestbrella/vault";
import { encode } from "uqr";
import { useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { useApp, useVault } from "../app-state";
import { directionOf, roughMetres, spotFrom, turnTo, type Direction } from "../around";
import { useCamera } from "../camera";
import { Button, Choices, Note, Screen, Sheet } from "../components";
import { pack } from "../content";
import { daysText, itemAmount, itemDate, offerName, statusName } from "../format";
import { clock, t } from "../i18n";
import { useRoute } from "../router";
import { HERE, ME } from "../sample";

export const LABEL_PREFIX = "nestbrella:box:";
export const labelText = (box: StorageContainer) => LABEL_PREFIX + box.markerId;

/** Drawn once per box as one path, so a shelf of labels stays cheap to move. */
export function Qr({ text }: { text: string }) {
  const { size, path } = useMemo(() => {
    const { data, size } = encode(text, { border: 2, ecc: "M" });
    return { size, path: data.flatMap((row, y) => row.map((on, x) => (on ? `M${x} ${y}h1v1h-1z` : ""))).join("") };
  }, [text]);
  return <svg className="qr" viewBox={`0 0 ${size} ${size}`} shapeRendering="crispEdges" aria-hidden="true"><path d={path} /></svg>;
}

function boxSummary(vault: PersonalVault, box: StorageContainer, today: string) {
  if (box.locked) return { what: t("Locked"), cover: t("Opens when the locked vault is ready") };
  const items = vault.inventory.filter((i) => i.containerId === box.id);
  const best = pack.rates.map((r) => coverFor(vault.household, items, r.need, pack, today)!).sort((a, b) => b.days - a.days)[0]!;
  const names = items.map((i) => i.name.split(",")[0]).slice(0, 3).join(", ");
  return {
    what: names || t("Empty"),
    cover: best.days > 0 ? `${daysText(best.days, best.targetDays)} ${({ water: t("of water"), food: t("of food"), power: t("of phone power") } as Record<string, string>)[best.need]}` : "",
  };
}

/** Drag or arrow keys move the sample picture. */
function usePan(min: number, max: number, start: number, wrap = false) {
  const [x, setX] = useState(start);
  const drag = useRef<{ from: number; x: number } | undefined>(undefined);
  const fit = (v: number) => (wrap ? ((v % max) + max) % max : Math.min(max, Math.max(min, v)));
  return {
    x,
    handlers: {
      onPointerDown: (e: PointerEvent<HTMLElement>) => {
        if ((e.target as Element).closest("button")) return;
        drag.current = { from: e.clientX, x };
        e.currentTarget.setPointerCapture(e.pointerId);
      },
      onPointerMove: (e: PointerEvent) => { if (drag.current) setX(fit(drag.current.x - (e.clientX - drag.current.from))); },
      onPointerUp: () => { drag.current = undefined; },
      onPointerCancel: () => { drag.current = undefined; },
      onKeyDown: (e: KeyboardEvent) => {
        if (e.key === "ArrowRight") setX(fit(x + 40)); else if (e.key === "ArrowLeft") setX(fit(x - 40)); else return;
        e.preventDefault();
      },
    },
  };
}

export function Around() {
  const { query } = useRoute();
  const vault = useVault();
  const [side, setSide] = useState<"boxes" | "outside">(query.get("side") === "outside" ? "outside" : "boxes");
  return (
    <Screen title={t("Look around")} backTo="/supplies">
      {vault.sample && <Choices label={t("What are you looking for?")} value={side} onChange={setSide}
        options={[{ value: "boxes", label: t("My boxes") }, { value: "outside", label: t("Outside") }]} />}
      {side === "outside" && vault.sample ? <Outside /> : <Boxes />}
    </Screen>
  );
}

const GAP = 240;
const COLOURS = ["#4F7A8A", "#A37B50", "#6F8296", "#7D6A8C", "#4F7A5B"];

function Boxes() {
  const vault = useVault();
  const { today } = useApp();
  const [live, setLive] = useState(false);
  const [open, setOpen] = useState<string>();
  const [aimed, setAimed] = useState<string>();
  const boxes = vault.containers;
  const pan = usePan(0, Math.max(0, (boxes.length - 1) * GAP), GAP);
  const nearest = Math.round(pan.x / GAP);
  const picture = Math.abs(pan.x - nearest * GAP) < 85 ? boxes[nearest] : undefined;
  const hit = live ? boxes.find((b) => b.id === aimed) : picture;
  const info = hit && boxSummary(vault, hit, today);
  const opened = boxes.find((b) => b.id === open);

  if (boxes.length === 0) {
    return <section className="card stack narrow"><h2>{t("Label a box first")}</h2>
      <p>{t("Print a label, stick it on a storage box, and point your camera at it to see what's inside.")}</p>
      <a className="btn main" href="#/labels">{t("Make a label")}</a></section>;
  }
  return (
    <div className="cols">
      <div className="stack">
        {live ? <LiveBoxes boxes={boxes} onAim={setAimed} aimed={hit} info={info} onOpen={setOpen} /> : (
          <div className="viewer scene" tabIndex={0} role="group" aria-label={t("Sample picture of your boxes. Drag it, or use the left and right arrow keys, to aim.")} {...pan.handlers}>
            <div className="shelf" style={{ transform: `translateX(${-pan.x}px)` }}>
              {boxes.map((b, i) => (
                <div className="box" key={b.id} style={{ left: i * GAP, background: COLOURS[i % COLOURS.length] }}>
                  {b !== hit && <span className="tag">{b.label}</span>}
                  <Qr text={labelText(b)} />
                </div>
              ))}
            </div>
            <div className={hit ? "aim locked" : "aim"} aria-hidden="true" />
            {hit && info ? <BoxCard name={hit.label} info={info} onOpen={() => setOpen(hit.id)} /> : <p className="pill">{t("Point at a label")}</p>}
          </div>
        )}
        <Button kind="outline" onClick={() => { setLive(!live); setAimed(undefined); }}>{live ? t("Use the sample picture") : t("Use my camera")}</Button>
        {!live && <p className="hint">{t("Drag the picture to move the camera.")}</p>}
      </div>
      <div className="stack">
        <section><h2>{t("Your boxes")}</h2>
          {boxes.map((b) => {
            const s = boxSummary(vault, b, today);
            return <button type="button" className="line" key={b.id} onClick={() => setOpen(b.id)}>
              <span><strong>{b.label}</strong><span className="muted">{s.what}</span></span><span className="amount small">{b.locked ? "" : s.cover}</span></button>;
          })}</section>
        <Note>{t("Only this device can see what is in your boxes. A label holds a random number and nothing else.")}</Note>
        <a href="#/labels">{t("Boxes and labels")}</a>
      </div>
      {opened && (
        <Sheet title={opened.label} onClose={() => setOpen(undefined)}>
          {opened.locked ? <p>{t("Medicines need an encrypted vault. That isn't built yet, so nothing is stored here.")}</p>
            : vault.inventory.filter((i) => i.containerId === opened.id).map((i) => (
              <a className="line" key={i.id} href={`#/supplies/edit/${i.id}`}><span><strong>{i.name}</strong><span className="muted">{itemDate(i, today)}</span></span><span className="amount">{itemAmount(i)}</span></a>))}
          {!opened.locked && !vault.inventory.some((i) => i.containerId === opened.id) && <p>{t("Empty. Choose this box when you add or change an item.")}</p>}
          <Button onClick={() => setOpen(undefined)}>{t("Close")}</Button>
        </Sheet>
      )}
    </div>
  );
}

function BoxCard({ name, info, onOpen }: { name: string; info: { what: string; cover: string }; onOpen: () => void }) {
  return (
    <button type="button" className="ar-card" onClick={onOpen}>
      <strong>{name}</strong><span>{info.what}</span>{info.cover && <strong className="small">{info.cover}</strong>}
    </button>
  );
}

function LiveBoxes({ boxes, onAim, aimed, info, onOpen }: {
  boxes: StorageContainer[]; onAim: (id: string | undefined) => void; aimed?: StorageContainer; info?: { what: string; cover: string }; onOpen: (id: string) => void;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const [marks, setMarks] = useState<{ box: StorageContainer; x: number; y: number }[]>([]);
  const lastSeen = useRef(0);
  const state = useCamera(video, "label", true, (codes, frame) => {
    const v = video.current;
    if (!v) return;
    // The video fills its frame and is cropped, so frame positions need the same crop.
    const scale = Math.max(v.clientWidth / frame.width, v.clientHeight / frame.height);
    const found = codes.flatMap((c) => {
      const box = boxes.find((b) => labelText(b) === c.text);
      if (!box) return [];
      const p = c.position;
      const cx = (p.topLeft.x + p.topRight.x + p.bottomLeft.x + p.bottomRight.x) / 4;
      const cy = (p.topLeft.y + p.topRight.y + p.bottomLeft.y + p.bottomRight.y) / 4;
      return [{ box, x: v.clientWidth / 2 + (cx - frame.width / 2) * scale, y: v.clientHeight / 2 + (cy - frame.height / 2) * scale }];
    });
    if (found.length) {
      lastSeen.current = Date.now();
      const off = (m: { x: number; y: number }) => Math.hypot(m.x - v.clientWidth / 2, m.y - v.clientHeight / 2);
      setMarks(found);
      onAim(found.sort((a, b) => off(a) - off(b))[0]!.box.id);
    } else if (Date.now() - lastSeen.current > 1000) { // shaky hands: keep the card for a second
      setMarks([]);
      onAim(undefined);
    }
  });
  const text = { starting: t("Starting the camera"), on: t("Point at a label"), denied: t("The camera is blocked. The list has the same information."),
    missing: t("No camera found. The list has the same information."), failed: t("The camera stopped. The list has the same information.") }[state];
  return (
    <div className="viewer">
      <video ref={video} muted playsInline />
      {marks.map((m) => m.box.id !== aimed?.id && <span className="tag floating" key={m.box.id} style={{ left: m.x, top: m.y }}>{m.box.label}</span>)}
      <div className={aimed ? "aim locked" : "aim"} aria-hidden="true" />
      {aimed && info ? <BoxCard name={aimed.label} info={info} onOpen={() => onOpen(aimed.id)} /> : <p className="pill" role="status">{text}</p>}
    </div>
  );
}

interface Target { id: string; title: string; note?: string; place: Extract<Place, { by: "point" }> }
const PX_PER_DEGREE = 5;

function Outside() {
  const { circle, role } = useApp();
  const pan = usePan(0, 360 * PX_PER_DEGREE, 0, true);
  const heading = pan.x / PX_PER_DEGREE;
  const point = (p?: Place) => (p?.by === "point" ? p : undefined);
  const targets: Target[] = [
    ...circle.requests.filter((r) => r.householdId !== ME.household).flatMap((r) => { const p = point(r.place); return p ? [{ id: r.requestId, title: `${r.who} ${statusName(r.status)}`, note: t("Shared until {time}", { time: clock(r.placeExpiresAt!) }), place: p }] : []; }),
    ...circle.offers.flatMap((o) => { const p = point(o.place); return p ? [{ id: o.offerId, title: o.note || offerName(o.kind), note: t("Offered by {who}", { who: o.who }), place: p }] : []; }),
    ...circle.rallies.flatMap((r) => { const p = point(r.place); return p ? [{ id: r.rallyId, title: r.label, note: t("Meeting place"), place: p }] : []; }),
  ];
  const list = targets.map((x) => { const spot = spotFrom(HERE, x.place); return { ...x, spot, turn: turnTo(spot.bearing, heading), dir: directionOf(spot, heading) }; })
    .sort((a, b) => a.spot.distanceM - b.spot.distanceM);
  const ahead = [...list].filter((x) => x.dir === "ahead").sort((a, b) => Math.abs(a.turn) - Math.abs(b.turn))[0];
  const next = ahead ?? [...list].sort((a, b) => Math.abs(a.turn) - Math.abs(b.turn))[0];
  const say = (d: Direction, m: number) => {
    const n = roughMetres(m);
    return { here: t("Very close. Look for it"), ahead: t("Straight on, about {n} m", { n }), left: t("Turn left, about {n} m", { n }),
      right: t("Turn right, about {n} m", { n }), behind: t("Behind you, about {n} m", { n }) }[d];
  };
  return (
    <div className="cols">
      <div className="stack">
        <div className="viewer scene street" tabIndex={0} role="group" aria-label={t("Sample street. Drag it, or use the left and right arrow keys, to turn.")} {...pan.handlers}
          style={{ backgroundPositionX: `${-pan.x}px, 0` }}>
          {next && (
            <div className="arrow-card">
              <svg viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="32" r="30" /><path d="M32 13L48 46L32 38L16 46Z" transform={`rotate(${next.turn} 32 32)`} /></svg>
              <div><strong>{next.title}</strong><span>{say(next.dir, next.spot.distanceM)}</span><strong className="small">{next.note}</strong></div>
            </div>
          )}
          <p className="pill">{t("Stand still while you look")}</p>
        </div>
        <p className="hint">{t("Drag the picture to turn. On a phone, a later version will use the camera and compass here.")}</p>
      </div>
      <div className="stack">
        <section aria-live="off"><h2>{t("Places near you")}</h2>
          {list.map((x) => <div className="line" key={x.id}><span><strong>{x.title}</strong><span className="muted">{x.note}</span></span><span className="amount small">{say(x.dir, x.spot.distanceM)}</span></div>)}</section>
        <Note icon="circle">{t("People choose to add a place each time. Nobody is tracked.")}{role === "member" && ` ${t("Members don't see where help is needed. Leads and responders do.")}`}</Note>
      </div>
    </div>
  );
}
