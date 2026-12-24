import { buildCircle, readableBy, type CircleState, type OpenedEvent, type Role } from "@nestbrella/circle";
import { allCover, localDate, openTasks, weekTasks, type Cover, type Task } from "@nestbrella/engine";
import { confirm, release, type ShareDraft } from "@nestbrella/share";
import { emptyVault, type IsoDate, type PersonalVault } from "@nestbrella/vault";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { pack } from "./content";
import { ME, nextEvent, SAMPLE_LASTS_MS, sampleEvents, sampleVault } from "./sample";
import { circleStore, vaultStore, type CircleLocal } from "./storage";

export interface App {
  vault: PersonalVault | undefined;
  now: number;
  today: IsoDate;
  covers: Cover[];
  open: Task[];
  week: Task[];
  /** Set when the browser refused to store data. */
  storageFailed: boolean;
  update(change: (v: PersonalVault) => PersonalVault): void;
  replaceVault(v: PersonalVault): void;
  startOwn(): void;
  startSample(): void;
  eraseEverything(): Promise<void>;

  circle: CircleState;
  role: Role;
  setRole(role: Role): void;
  /** Sends drafts the user has just seen and confirmed. */
  send(drafts: ShareDraft[], author?: string): void;
  myEvents: OpenedEvent[];

  toast: string;
  say(message: string): void;
}

const Ctx = createContext<App | undefined>(undefined);
export function useApp(): App {
  const app = useContext(Ctx);
  if (!app) throw new Error("useApp needs AppProvider");
  return app;
}
/** For screens that are only reachable once a household exists. */
export function useVault(): PersonalVault {
  const { vault } = useApp();
  if (!vault) throw new Error("no vault");
  return vault;
}

const freshCircle = (): CircleLocal => ({ role: "member", startedAt: Date.now(), events: [] });

export function AppProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [vault, setVault] = useState<PersonalVault>();
  const [local, setLocal] = useState<CircleLocal>(freshCircle);
  const [storageFailed, setStorageFailed] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const [toast, setToast] = useState("");
  const timer = useRef<number>(undefined);

  useEffect(() => {
    Promise.all([vaultStore.load(), circleStore.load()])
      .then(([v, c]) => {
        setVault(v);
        if (c && Date.now() - c.startedAt < SAMPLE_LASTS_MS) setLocal(c);
        else if (c) setLocal({ ...freshCircle(), role: c.role });
      })
      .catch(() => setStorageFailed(true))
      .finally(() => setReady(true));
    const tick = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(tick);
  }, []);

  const failed = useCallback(() => setStorageFailed(true), []);
  useEffect(() => { if (ready && vault) vaultStore.save(vault).catch(failed); }, [ready, vault, failed]);
  useEffect(() => { if (ready) circleStore.save(local).catch(failed); }, [ready, local, failed]);

  const say = useCallback((message: string) => {
    window.clearTimeout(timer.current);
    setToast(message);
    timer.current = window.setTimeout(() => setToast(""), 4000);
  }, []);

  const today = localDate(new Date(now));
  const rules = useMemo(() => {
    if (!vault) return { covers: [], open: [], week: [] };
    const open = openTasks(vault, pack, today);
    return { covers: allCover(vault, pack, today), open, week: weekTasks(open, pack) };
  }, [vault, today]);

  const base = useMemo(() => sampleEvents(local.startedAt, local.role), [local.startedAt, local.role]);
  const circle = useMemo(
    () => buildCircle(readableBy([...base, ...local.events], ME.device, local.role), now),
    [base, local, now],
  );
  const myEvents = useMemo(() => [...base, ...local.events].filter((e) => e.author === ME.device), [base, local.events]);

  const app: App = {
    vault, now, today, ...rules, storageFailed, circle, role: local.role, myEvents, toast, say,
    update: (change) => setVault((v) => (v ? change(v) : v)),
    replaceVault: setVault,
    startOwn: () => setVault(emptyVault(pack.id, pack.targetDays)),
    startSample: () => { setVault(sampleVault(today)); setLocal(freshCircle()); },
    eraseEverything: async () => {
      setVault(undefined);
      setLocal(freshCircle());
      await Promise.all([vaultStore.clear(), circleStore.clear()]).catch(failed);
    },
    setRole: (role) => setLocal((l) => ({ ...l, role })),
    send: (drafts, author = ME.device) => {
      const at = Date.now();
      const released = drafts.map((d) => release(confirm(d, at)));
      setNow(at);
      setLocal((l) => {
        const sample = sampleEvents(l.startedAt, l.role);
        return { ...l, events: released.reduce(
          (own, r) => [...own, nextEvent(sample, own, author, r.body, r.sealed)], l.events) };
      });
    },
  };
  return ready ? <Ctx value={app}>{children}</Ctx> : null;
}
