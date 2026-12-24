import { useEffect, useMemo, useRef, useState, type PointerEvent, type MouseEvent } from "react";
import { Icon, Logo } from "../components";
import { communityMap, type Area } from "../content";
import { t } from "../i18n";
import { arch, landPath, PANE, project, snap, VIEWS, type View } from "../world";

/**
 * The public world map. It needs no home set up and never reads the vault or a circle:
 * everything here comes from the published file in content/community-map.
 */
const { kinds, activities, areas, rules } = communityMap;
const activity = new Map(activities.map((a) => [a.id, a]));
const kindName = new Map(kinds.map((k) => [k.id, k.name]));
const places = areas.map((a) => ({ ...a, ...snap(project(a.at)), help: [...new Set(a.does.map((d) => activity.get(d)!.kind))] }));
type Place = (typeof places)[number];

const ICONS: Record<string, string> = {
  water: "M12 4c4 5 6 8 6 11a6 6 0 0 1-12 0c0-3 2-6 6-11z",
  power: "M13 3 6 14h5l-1 7 8-12h-5z",
  food: "M4 11h16a8 8 0 0 1-16 0zM9 7V4M13 7V4M8 21h8",
  aid: "M9 4h6v5h5v6h-5v5H9v-5H4V9h5z",
  weather: "M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.4 1.4M17.6 17.6 19 19M5 19l1.4-1.4M17.6 6.4 19 5",
  check: "M5 21V10a7 7 0 0 1 14 0v11zM15 14v1",
  skills: "M8 8a3 3 0 1 0 0-.01M16 8a3 3 0 1 0 0-.01M2 20c0-5 3-7 6-7s4 1.5 4 3c0-1.5 1-3 4-3s6 2 6 7",
};

const fold = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
const searchable = new Map(places.map((p) => [p.id,
  fold([p.name, p.region, ...p.does.map((d) => activity.get(d)!.name), ...p.help.map((k) => kindName.get(k)!)].join(" "))]));
const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const scrollToId = (id: string) => document.getElementById(id)?.scrollIntoView({ behavior: calm() ? "auto" : "smooth", block: "start" });

export function WorldMap({ area }: { area?: string }) {
  const known = (id?: string) => places.some((p) => p.id === id);
  const [kind, setKind] = useState("");
  const [region, setRegion] = useState("World");
  const [search, setSearch] = useState("");
  const [picked, setPicked] = useState<string>(known(area) ? area! : places[0]!.id);
  const searchBox = useRef<HTMLInputElement>(null);

  useEffect(() => { document.title = `${t("World community map")} · Nestbrella`; }, []);
  // A link to another area opened while the map is on screen.
  useEffect(() => { if (known(area)) { clear(); setPicked(area!); } }, [area]);

  const shown = useMemo(() => {
    const words = fold(search);
    return places.filter((p) => (!kind || p.help.includes(kind)) && (region === "World" || p.region === region)
      && searchable.get(p.id)!.includes(words));
  }, [kind, region, search]);
  // Filters can hide the picked area. The first one left stands in for it.
  const current = shown.find((p) => p.id === picked) ?? shown[0];

  function clear() { setKind(""); setRegion("World"); setSearch(""); }
  function pick(id: string) {
    setPicked(id);
    // Makes the address shareable without adding a step to the Back button.
    history.replaceState(null, "", `#/map/${id}`);
  }
  const step = (by: number) => pick(shown[(shown.indexOf(current!) + by + shown.length) % shown.length]!.id);

  const summary = [
    shown.length === 1 ? t("1 example area") : t("{n} example areas", { n: shown.length }),
    region === "World" ? t("around the world") : t("in {region}", { region: t(region) }),
  ].join(" ") + (kind ? `, ${t("helping with {kind}", { kind: t(kindName.get(kind)!).toLowerCase() })}` : "");

  return (
    <div className="wm">
      <div className="wm-night wm-band"><div className="wm-in">
        <header className="wm-head">
          <a className="wm-brand" href="#/"><Logo size={40} />Nestbrella</a>
          <div className="wm-links">
            <button type="button" onClick={() => scrollToId("wm-areas")}>{t("All areas")}</button>
            <button type="button" onClick={() => scrollToId("wm-privacy")}>{t("What we show")}</button>
            <a href="#/">{t("Open the app")}</a>
          </div>
        </header>
        <main id="main" className="wm-main">
          <div className="wm-top">
            <h1>{t("See where neighbours are helping, and how")}</h1>
            <p>{t("Each lit window stands for many neighbour groups across a wide area, never one group.")} <strong>{t("These areas are made-up examples until real groups join.")}</strong></p>
          </div>
          <div className="wm-chips" role="group" aria-label={t("Kind of help")}>
            {[{ id: "", name: "All help" }, ...kinds].map((k) => (
              <button key={k.id} type="button" aria-pressed={k.id === kind} onClick={() => setKind(k.id)}>
                {t(k.name)}<small>{places.filter((p) => !k.id || p.help.includes(k.id)).length}</small>
              </button>
            ))}
          </div>
          <div className="wm-stage" id="wm-stage">
            <div>
              <MapView shown={shown} current={current} to={VIEWS[region]!} onPick={pick} />
              <div className="wm-chips wm-regions" role="group" aria-label={t("Region")}>
                {Object.keys(VIEWS).map((r) => <button key={r} type="button" aria-pressed={r === region} onClick={() => setRegion(r)}>{t(r)}</button>)}
              </div>
              <p className="wm-key">{t("A window marks the middle of a wide area. It does not show where any group is.")}</p>
            </div>
            <AreaCard shown={shown} current={current} kind={kind} onPick={pick} onStep={step} />
          </div>
        </main>
      </div></div>

      <section className="wm-band wm-light" id="wm-areas"><div className="wm-in">
        <div className="wm-bar">
          <div><h2>{t("What communities are doing, area by area")}</h2><p aria-live="polite">{summary}</p></div>
          <label className="wm-find">{t("Search by area or activity")}
            <input ref={searchBox} type="search" autoComplete="off" placeholder={t("Try “water” or “Africa”")} value={search} onChange={(e) => setSearch(e.target.value)} />
          </label>
        </div>
        <ul className="wm-list">
          {shown.map((p) => (
            <li key={p.id}>
              <button type="button" onClick={() => { pick(p.id); scrollToId(innerWidth > 1000 ? "wm-stage" : "wm-card"); }}>
                <KindWindow kind={kind || p.help[0]!} />
                <span><b>{t(p.name)}</b>{p.does.map((d) => <span key={d}>{t(activity.get(d)!.name)}</span>)}</span>
              </button>
            </li>
          ))}
        </ul>
        {shown.length === 0 && (
          <div className="wm-none"><p>{t("No areas match that yet.")}</p>
            <button type="button" className="btn dusk" onClick={() => { clear(); searchBox.current?.focus(); }}>{t("Show all areas")}</button></div>
        )}
      </div></section>

      <section className="wm-band wm-dusk" id="wm-privacy"><div className="wm-in wm-rules">
        <div>
          <h2>{t("Built so nobody can be traced")}</h2>
          <p>{t("A neighbour group, called a circle, is private unless its members choose to be counted here. Even then it is never shown on its own.")}</p>
          <p><strong>{t("An area lights up only when at least {circles} circles and {homes} homes have joined in.", { circles: rules.circlesPerArea, homes: rules.homesPerArea })}</strong> {t("An activity appears only when {n} or more of those circles do it. With fewer, the area stays dark or joins a wider one.", { n: rules.circlesPerActivity })}</p>
          <p>{t("The map changes {n} times a year, all at once, so a change says little about who joined or when.", { n: rules.updatesPerYear })}</p>
        </div>
        <div><h3>{t("What is public")}</h3><Rules lit items={PUBLIC} /></div>
        <div><h3>{t("What is never published")}</h3><Rules items={NEVER} /></div>
      </div></section>

      <section className="wm-band wm-light"><div className="wm-in wm-risk">
        <h2>{t("What risk remains")}</h2>
        <div>
          <p>{t("No public map can promise zero risk. These are the limits we know about.")}</p>
          <ul>{RISKS.map(([title, text]) => <li key={title}><strong>{t(title)}</strong> {t(text)}</li>)}</ul>
        </div>
      </div></section>

      <footer className="wm-band wm-foot"><div className="wm-in">
        <a className="wm-brand" href="#/"><Logo size={40} />Nestbrella</a>
        <p>{t("Ready at home. Ready together. The app is still being built.")}</p>
      </div></footer>
    </div>
  );
}

const PUBLIC = ["The name of a wide area", "Activities picked from a fixed list", "A general idea to borrow for each activity"];
const NEVER = ["Any single circle, its name or its size", "Towns, streets, addresses or map points",
  "Names, photos, contacts or anything typed by a member", "Exact counts, join dates or live activity",
  "What homes own, need or lack, and requests for help"];
const RISKS: [string, string][] = [
  ["People can tell on themselves.", "If a member posts elsewhere that their street is on this map, we cannot undo that."],
  ["Someone could invent circles", "to reach the minimum for an area. They would still learn only which activities on our fixed list happen somewhere in it."],
  ["A lit area says that groups exist there.", "Where that alone could put people in danger, the area stays dark."],
  ["Someone has to do the counting.", "The service that adds up circles could learn which wide area each one picked. It should not ask for names or keep single entries once an update is out."],
  ["Copies last.", "A circle can leave before the next update, but older copies of the map may still exist."],
  ["Web hosts can see visitors’ internet addresses.", "That applies to any website and is separate from what the map shows."],
];

function Rules({ items, lit }: { items: string[]; lit?: boolean }) {
  return <ul>{items.map((text) => (
    <li key={text}><svg viewBox="0 0 20 25" aria-hidden="true"><path d="M1 25V10a9 9 0 0 1 18 0v15z" className={lit ? "lit" : "wm-dark"} /></svg>{t(text)}</li>
  ))}</ul>;
}

function KindWindow({ kind }: { kind: string }) {
  return (
    <svg className="wm-window" viewBox="0 0 46 56" aria-hidden="true">
      <path d="M1 56V23a22 22 0 0 1 44 0v33z" className="lit" />
      <path transform="translate(11 18)" d={ICONS[kind]} />
    </svg>
  );
}

function AreaCard({ shown, current, kind, onPick, onStep }:
  { shown: Place[]; current?: Place; kind: string; onPick: (id: string) => void; onStep: (by: number) => void }) {
  if (!current) {
    return <article className="wm-card" id="wm-card" aria-live="polite"><h2>{t("No lit windows here yet")}</h2><p>{t("Try another kind of help, or go back to the whole world.")}</p></article>;
  }
  const does = current.does.map((d) => activity.get(d)!);
  const idea = (does.find((a) => a.kind === kind) ?? does[0]!).idea;
  return (
    <article className="wm-card" id="wm-card" aria-live="polite">
      <div><h2>{t(current.name)}</h2><p className="wm-where">{t("Example area, {n} or more circles together", { n: rules.circlesPerArea })}</p></div>
      <div>
        <h3>{t("What neighbours are doing")}</h3>
        <ul className="wm-acts">{does.map((a) => <li key={a.id}><KindWindow kind={a.kind} /><span>{t(a.name)}</span></li>)}</ul>
      </div>
      <div className="wm-idea"><h3>{t("An idea to borrow")}</h3>{t(idea)}</div>
      {shown.filter((p) => p.cell === current.cell && p !== current).map((p) => (
        <button key={p.id} type="button" className="link" onClick={() => onPick(p.id)}>{t("Also in this window: {name}", { name: t(p.name) })}</button>
      ))}
      <div className="wm-step">
        <span>{t("{n} of {total}", { n: shown.indexOf(current) + 1, total: shown.length })}</span>
        <button type="button" aria-label={t("Previous area")} onClick={() => onStep(-1)}><Icon name="back" /></button>
        <button type="button" className="wm-next" aria-label={t("Next area")} onClick={() => onStep(1)}><Icon name="back" /></button>
      </div>
    </article>
  );
}

function MapView({ shown, current, to, onPick }: { shown: Place[]; current?: Place; to: View; onPick: (id: string) => void }) {
  const svg = useRef<SVGSVGElement>(null);
  const [size, setSize] = useState({ w: 800, h: 400 });
  const [hover, setHover] = useState<Area["id"]>();
  const view = useGlide(to);

  useEffect(() => {
    const box = new ResizeObserver(([entry]) => {
      const { width, height } = entry!.contentRect;
      if (width && height) setSize({ w: width, h: height });
    });
    box.observe(svg.current!);
    return () => box.disconnect();
  }, []);

  const [cx, cy, width] = view;
  const px = width / size.w; // cells in one screen pixel, so windows and words keep their size when zoomed
  const height = size.h * px;
  const pane = Math.max(1, (size.w < 600 ? 9 : 12) * px);
  const named = shown.find((p) => p.id === hover) ?? current;

  // Two wide areas can share a cell, and then share one window.
  const cells = new Map<string, { x: number; y: number; on: boolean; picked: boolean }>();
  for (const p of places) {
    const was = cells.get(p.cell);
    cells.set(p.cell, { x: p.x, y: p.y, on: !!was?.on || shown.includes(p), picked: !!was?.picked || p === current });
  }
  const order = [...cells].sort(([, a], [, b]) => Number(a.picked) - Number(b.picked) || Number(a.on) - Number(b.on));

  /** The nearest lit window, within a finger's reach. */
  function near(e: MouseEvent): Place | undefined {
    const box = svg.current!.getBoundingClientRect();
    const x = cx + (e.clientX - box.left - box.width / 2) * px, y = cy + (e.clientY - box.top - box.height / 2) * px;
    const far = (p: Place) => Math.hypot(p.x - x, p.y - y);
    const best = shown.reduce<Place | undefined>((a, b) => (a && far(a) <= far(b) ? a : b), undefined);
    return best && far(best) < 26 * px ? best : undefined;
  }

  const flip = named && named.x > cx + width * 0.15;
  return (
    <svg ref={svg} className="wm-map" role="img" aria-label={t("World map of areas. Every area is also in the list below the map.")}
      viewBox={`${cx - width / 2} ${cy - height / 2} ${width} ${height}`} style={{ cursor: hover ? "pointer" : "default" }}
      onClick={(e) => { const p = near(e); if (p) onPick(p.id); }}
      onPointerMove={(e: PointerEvent) => { if (e.pointerType === "mouse") setHover(near(e)?.id); }}
      onPointerLeave={() => setHover(undefined)}>
      <defs><radialGradient id="wm-glow"><stop offset="0" stopColor="#FFC23D" stopOpacity=".5" /><stop offset="1" stopColor="#FFC23D" stopOpacity="0" /></radialGradient></defs>
      <path d={landPath} fill="#2F4869" />
      {order.map(([cell, c]) => {
        if (!c.on) return <path key={cell} d={arch(c.x, c.y, PANE.w, PANE.h)} fill="#5F7690" />;
        const w = c.picked ? pane * 1.55 : pane;
        return (
          <g key={cell}>
            <circle cx={c.x} cy={c.y} r={w * 1.9} fill="url(#wm-glow)" />
            <path d={arch(c.x, c.y, w, w * 1.3)} className="lit" stroke={c.picked ? "#fff" : "#14233A"} strokeWidth={(c.picked ? 2.5 : 1.5) * px} />
          </g>
        );
      })}
      {named && (
        <text x={named.x + (flip ? -1 : 1) * pane * 1.25} y={named.y + 5.25 * px} fontSize={15 * px} strokeWidth={5 * px} textAnchor={flip ? "end" : "start"}>{t(named.name)}</text>
      )}
    </svg>
  );
}

/** Eases from the view on screen to the next one. Jumps when the device asks for less motion. */
function useGlide(to: View): View {
  const [view, setView] = useState(to);
  const now = useRef(view);
  now.current = view;
  useEffect(() => {
    const from = now.current;
    if (from === to) return;
    if (calm()) { setView(to); return; }
    const start = performance.now();
    let frame = requestAnimationFrame(function tick(time) {
      const k = Math.min(1, Math.max(0, (time - start) / 450)), eased = 1 - (1 - k) ** 3;
      const mix = (i: 0 | 1 | 2) => from[i] + (to[i] - from[i]) * eased;
      setView(k === 1 ? to : [mix(0), mix(1), mix(2)]);
      if (k < 1) frame = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(frame);
  }, [to]);
  return view;
}
