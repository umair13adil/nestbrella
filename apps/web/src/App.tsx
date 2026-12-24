import { useEffect } from "react";
import { useApp } from "./app-state";
import { Icon, Logo, type IconName } from "./components";
import { t } from "./i18n";
import { useRoute } from "./router";
import { Around } from "./screens/Around";
import { Circle, LeadDesk, Sharing } from "./screens/Circle";
import { EventMode } from "./screens/Event";
import { Labels } from "./screens/Labels";
import { GuideScreen, Plan, PrintPack } from "./screens/Plan";
import { Scan } from "./screens/Scan";
import { Settings } from "./screens/Settings";
import { ItemForm, Supplies } from "./screens/Supplies";
import { Today } from "./screens/Today";
import { Setup, Welcome } from "./screens/Welcome";
import { WorldMap } from "./screens/WorldMap";
import { UpdateNotice } from "./update";

const TABS: { path: string; label: string; icon: IconName; owns: string[] }[] = [
  { path: "#/", label: "Today", icon: "today", owns: ["", "settings"] },
  { path: "#/supplies", label: "Supplies", icon: "supplies", owns: ["supplies", "scan", "around", "labels"] },
  { path: "#/plan", label: "Plan", icon: "plan", owns: ["plan", "guides", "print"] },
  { path: "#/circle", label: "Circle", icon: "circle", owns: ["circle", "sharing"] },
];

export function App() {
  const { vault, toast, storageFailed } = useApp();
  const { parts, query } = useRoute();
  const [page = "", arg, id] = parts;
  const isMap = page === "map";
  // On the map, picking an area changes the address but not the place on the page.
  useEffect(() => { scrollTo(0, 0); }, [page, isMap || arg, isMap || id]);

  let view;
  // Public, so it opens with no home set up.
  if (isMap) return <><WorldMap area={arg} /><UpdateNotice /></>;
  if (!vault) view = <Welcome />;
  else if (vault.household.people.length === 0) view = <Setup />;
  else if (page === "event") view = <EventMode />;
  if (view) return <>{view}<Toast text={toast} /></>;

  switch (page) {
    case "supplies":
      view = arg === "add" ? <ItemForm key="add" /> : arg === "edit" ? <ItemForm key={id} id={id ?? "none"} /> : <Supplies />;
      break;
    case "scan": view = <Scan />; break;
    case "around": view = <Around key={query.get("side")} />; break;
    case "labels": view = <Labels />; break;
    case "plan": view = <Plan key={arg} part={arg} />; break;
    case "guides": view = <GuideScreen id={arg} />; break;
    case "print": view = <PrintPack />; break;
    case "settings": view = <Settings />; break;
    case "circle": view = arg === "lead" ? <LeadDesk /> : <Circle />; break;
    case "sharing": view = <Sharing />; break;
    default: view = <Today />;
  }
  return (
    <div className="shell">
      <a className="skip" href="#main" onClick={(e) => { e.preventDefault(); document.getElementById("main")?.focus(); }}>{t("Skip to content")}</a>
      <nav aria-label={t("Main")}>
        <span className="brand"><Logo size={36} />Nestbrella</span>
        {TABS.map((tab) => (
          <a key={tab.path} href={tab.path} aria-current={tab.owns.includes(page) ? "page" : undefined}><Icon name={tab.icon} />{t(tab.label)}</a>
        ))}
      </nav>
      <main id="main" tabIndex={-1}>
        {vault!.sample && <p className="banner no-print">{t("Sample home. Every name and number here is made up.")} <a href="#/settings">{t("Use my own")}</a></p>}
        {storageFailed && <p className="banner warn" role="alert">{t("This browser isn't saving your data, perhaps because of private browsing. It will be gone when you close the page.")}</p>}
        {view}
      </main>
      <UpdateNotice />
      <Toast text={toast} />
    </div>
  );
}

function Toast({ text }: { text: string }) {
  return <div className="toast" role="status">{text && <span>{text}</span>}</div>;
}
