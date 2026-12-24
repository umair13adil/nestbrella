import { windows } from "@nestbrella/engine";
import { useEffect, useId, useRef, type ButtonHTMLAttributes, type ReactNode } from "react";
import { back } from "./router";
import { t } from "./i18n";
import { useApp } from "./app-state";

const PATHS = {
  today: "M4 21V11a8 8 0 0 1 16 0v10zM9 21v-6h6v6",
  supplies: "M4 8h16v12H4zM3 4h18v4H3zM10 12h4",
  plan: "M6 3h9l4 4v14H6zM9 12h7M9 16h7",
  circle: "M12 4a3 3 0 1 0 0 6 3 3 0 0 0 0-6M5 14a3 3 0 1 0 0 6 3 3 0 0 0 0-6M19 14a3 3 0 1 0 0 6 3 3 0 0 0 0-6",
  check: "M5 12l5 5 9-10",
  lock: "M7 11h10a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-6a2 2 0 0 1 2-2M8 11V7a4 4 0 0 1 8 0v4",
  phone: "M5 4h4l2 5-2.500 1.500a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A15 15 0 0 1 3 6a2 2 0 0 1 2-2",
  water: "M12 3s6 7 6 11a6 6 0 0 1-12 0c0-4 6-11 6-11z",
  power: "M9 3v5M15 3v5M6 8h12v3a6 6 0 0 1-12 0zM12 17v4",
  plus: "M12 5v14M5 12h14",
  back: "M15 5l-7 7 7 7",
  gear: "M4 7h10M18 7h2M4 17h2M10 17h10M16 5v4M8 15v4",
  eye: "M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6",
  moon: "M20 14A8 8 0 1 1 10 4a7 7 0 0 0 10 10z",
} as const;
export type IconName = keyof typeof PATHS;

export function Icon({ name, size = 24 }: { name: IconName; size?: number }) {
  return (
    <svg className={name === "back" ? "icon flip" : "icon"} width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <path d={PATHS[name]} />
    </svg>
  );
}

export function Logo({ size = 52 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" aria-hidden="true" className="logo">
      <path d="M47 12a3 3 0 0 1 6 0V18H47Z" fill="currentColor" />
      <path d="M10 54A40 38 0 0 1 90 54Q76.700 43 63.300 54Q50 43 36.700 54Q23.300 43 10 54Z" fill="currentColor" />
      <path d="M37 92V71a13 13 0 0 1 26 0V92Z" fill="#FFC23D" />
    </svg>
  );
}

/** One window per day of cover. The words beside it always carry the meaning. */
export function Windows({ days, target, big }: { days: number; target: number; big?: boolean }) {
  const PANE = "M0 34V13a13 13 0 0 1 26 0V34Z";
  const id = useId();
  return (
    <div className={`windows ${big ? "big" : ""} ${target > 3 ? "many" : ""}`} aria-hidden="true">
      {windows(days, target).map((fill, i) => (
        <svg key={i} viewBox="0 0 26 34">
          <clipPath id={`${id}${i}`}><rect y={34 - 34 * fill} width="26" height={34 * fill} /></clipPath>
          <path d={PANE} className="pane" />
          <path d={PANE} className="lit" clipPath={`url(#${id}${i})`} />
          {fill > 0 && <path d="M1 33V13a12 12 0 0 1 24 0V33Z" className="frame" />}
        </svg>
      ))}
    </div>
  );
}

export function Button({ kind = "main", className = "", ...rest }:
  ButtonHTMLAttributes<HTMLButtonElement> & { kind?: "main" | "lamp" | "outline" | "dusk" }) {
  return <button type="button" {...rest} className={`btn ${kind} ${className}`} />;
}

export function Screen({ title, sub, backTo, action, children }:
  { title: string; sub?: ReactNode; backTo?: string; action?: ReactNode; children: ReactNode }) {
  useEffect(() => { document.title = `${title} · Nestbrella`; scrollTo(0, 0); }, [title]);
  return (
    <div className="screen">
      {backTo !== undefined && (
        <button type="button" className="back" onClick={() => back(backTo)}><Icon name="back" />{t("Back")}</button>
      )}
      <header className="title-row"><div><h1>{title}</h1>{sub && <p className="muted">{sub}</p>}</div>{action}</header>
      {children}
    </div>
  );
}

export function Field({ label, hint, error, children }:
  { label: string; hint?: ReactNode; error?: string; children: ReactNode }) {
  return (
    <label className={error ? "field bad" : "field"}>
      <span className="label">{label}</span>
      {children}
      {error ? <span className="error" role="alert">{error}</span> : hint && <span className="hint">{hint}</span>}
    </label>
  );
}

export function Stepper({ label, hint, value, onChange, max = 20 }:
  { label: string; hint?: string; value: number; onChange: (n: number) => void; max?: number }) {
  return (
    <div className="stepper" role="group" aria-label={label}>
      <div><strong>{label}</strong>{hint && <span className="hint">{hint}</span>}</div>
      <div className="stepper-ctl">
        <button type="button" aria-label={t("Fewer: {what}", { what: label })} disabled={value <= 0} onClick={() => onChange(value - 1)}>−</button>
        <output aria-live="polite">{value}</output>
        <button type="button" aria-label={t("More: {what}", { what: label })} disabled={value >= max} onClick={() => onChange(value + 1)}>+</button>
      </div>
    </div>
  );
}

export function Choices<T extends string>({ label, options, value, onChange }:
  { label: string; options: { value: T; label: string }[]; value: T | undefined; onChange: (v: T) => void }) {
  return (
    <fieldset className="choices">
      <legend className="label">{label}</legend>
      <div>
        {options.map((o) => (
          <button key={o.value} type="button" aria-pressed={o.value === value} onClick={() => onChange(o.value)}>{o.label}</button>
        ))}
      </div>
    </fieldset>
  );
}

/** Native dialog: focus stays inside, and Escape closes it. */
export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current!;
    d.showModal();
    // Start at the title, unless the sheet opened on a text field.
    if (!(document.activeElement instanceof HTMLInputElement)) d.querySelector("h2")!.focus();
    return () => d.close();
  }, []);
  return (
    <dialog ref={ref} aria-label={title} onCancel={(e) => { e.preventDefault(); onClose(); }}
      onClick={(e) => { if (e.target === ref.current) onClose(); }}>
      <div className="sheet"><h2 tabIndex={-1}>{title}</h2>{children}</div>
    </dialog>
  );
}

export function Note({ icon = "lock", children }: { icon?: IconName; children: ReactNode }) {
  return <p className="note"><Icon name={icon} /><span>{children}</span></p>;
}

/** Dials for a real home. Sample numbers are never dialled, because someone could own them. */
export function Call({ number, className = "call-text", children }: { number: string; className?: string; children: ReactNode }) {
  const { vault, say } = useApp();
  if (!vault?.sample) return <a className={className} href={`tel:${number.replace(/[^\d+*#]/g, "")}`}>{children}</a>;
  return <button type="button" className={className} onClick={() => say(t("This is a sample number, so nothing was dialled."))}>{children}</button>;
}
