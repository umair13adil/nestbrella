/**
 * English source text is the key, so untranslated text still reads correctly.
 * A language is a map from source text to translation, added in `catalogues`.
 */
type Params = Record<string, string | number>;
interface Catalogue { dir: "ltr" | "rtl"; text: Record<string, string> }

const catalogues: Record<string, Catalogue> = { en: { dir: "ltr", text: {} } };
const language = "en";

export function t(source: string, params: Params = {}): string {
  const text = catalogues[language]!.text[source] ?? source;
  return text.replace(/\{(\w+)\}/g, (whole, key: string) => {
    const v = params[key];
    return v === undefined ? whole : typeof v === "number" ? number(v) : v;
  });
}

export function number(n: number, digits = 2): string {
  return new Intl.NumberFormat(language, { maximumFractionDigits: digits }).format(n);
}

export function applyLanguage(): void {
  // ?dir=rtl mirrors the layout, to check it before a right-to-left language ships.
  const forced = new URLSearchParams(location.search).get("dir");
  document.documentElement.lang = language;
  document.documentElement.dir = forced === "rtl" ? "rtl" : catalogues[language]!.dir;
}

/** The device's own date style, as long as it is in the language on screen. */
const locale = () => (navigator.language.startsWith(language) ? navigator.language : language);

/** Always spells the month, because 03/04 means two different days. */
export function longDate(iso: string): string {
  return new Intl.DateTimeFormat(locale(), { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" })
    .format(new Date(`${iso}T00:00:00Z`));
}

export function clock(ms: number): string {
  return new Intl.DateTimeFormat(locale(), { hour: "numeric", minute: "2-digit" }).format(new Date(ms));
}

export function ago(at: number, now: number): string {
  const min = Math.max(0, Math.round((now - at) / 60_000));
  if (min < 1) return t("just now");
  if (min < 60) return min === 1 ? t("1 minute ago") : t("{n} minutes ago", { n: min });
  const h = Math.floor(min / 60);
  if (h < 48) return h === 1 ? t("1 hour ago") : t("{n} hours ago", { n: h });
  return t("{n} days ago", { n: Math.floor(h / 24) });
}

export function until(daysLeft: number): string {
  if (daysLeft < 0) return daysLeft === -1 ? t("1 day past its date") : t("{n} days past its date", { n: -daysLeft });
  if (daysLeft === 0) return t("today");
  if (daysLeft === 1) return t("tomorrow");
  if (daysLeft < 60) return t("in {n} days", { n: daysLeft });
  if (daysLeft < 730) return t("in {n} months", { n: Math.floor(daysLeft / 30.4) });
  return t("in {n} years", { n: Math.floor(daysLeft / 365.25) });
}
