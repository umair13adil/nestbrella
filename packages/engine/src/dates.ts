import type { IsoDate } from "@nestbrella/vault";

const DAY = 86_400_000;
const pad = (n: number, w = 2) => String(n).padStart(w, "0");
const toUtc = (d: IsoDate) => Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10));
const iso = (y: number, m: number, d: number): IsoDate => `${pad(y, 4)}-${pad(m)}-${pad(d)}`;
const lastDay = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();

/** The calendar date on the user's own clock. */
export function localDate(now: Date): IsoDate {
  return iso(now.getFullYear(), now.getMonth() + 1, now.getDate());
}

export function daysBetween(from: IsoDate, to: IsoDate): number {
  return Math.round((toUtc(to) - toUtc(from)) / DAY);
}

export function addDays(date: IsoDate, days: number): IsoDate {
  return new Date(toUtc(date) + days * DAY).toISOString().slice(0, 10);
}

/** Adds months and stays inside the target month: 31 Aug + 6 months = 28 Feb. */
export function addMonths(date: IsoDate, months: number): IsoDate {
  const total = +date.slice(0, 4) * 12 + (+date.slice(5, 7) - 1) + months;
  const y = Math.floor(total / 12);
  const m = (total % 12) + 1;
  return iso(y, m, Math.min(+date.slice(8, 10), lastDay(y, m)));
}

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const fullYear = (y: string) => (y.length === 2 ? 2000 + +y : +y);
const valid = (y: number, m: number, d: number) =>
  y >= 2000 && y <= 2099 && m >= 1 && m <= 12 && d >= 1 && d <= lastDay(y, m);

/**
 * Reads the date printed on a label. Returns every date it could mean:
 * none when it is not a date, two when day and month could be swapped.
 * A month without a day means the end of that month.
 */
export function readLabelDate(text: string): IsoDate[] {
  const s = text.trim().toLowerCase();
  let m = /^(\d{4})[-/. ](\d{1,2})[-/. ](\d{1,2})$/.exec(s);
  if (m) return valid(+m[1]!, +m[2]!, +m[3]!) ? [iso(+m[1]!, +m[2]!, +m[3]!)] : [];

  m = /^(\d{1,2})[-/. ](\d{1,2})[-/. ](\d{4}|\d{2})$/.exec(s);
  if (m) {
    const y = fullYear(m[3]!), a = +m[1]!, b = +m[2]!;
    const dayFirst = valid(y, b, a) ? [iso(y, b, a)] : [];
    const monthFirst = valid(y, a, b) ? [iso(y, a, b)] : [];
    return [...new Set([...dayFirst, ...monthFirst])];
  }

  m = /^(\d{4})[-/. ](\d{1,2})$/.exec(s);
  if (m) return valid(+m[1]!, +m[2]!, 1) ? [iso(+m[1]!, +m[2]!, lastDay(+m[1]!, +m[2]!))] : [];
  m = /^(\d{1,2})[-/. ](\d{4})$/.exec(s);
  if (m) return valid(+m[2]!, +m[1]!, 1) ? [iso(+m[2]!, +m[1]!, lastDay(+m[2]!, +m[1]!))] : [];

  m = /^(?:(\d{1,2})[-/. ]*)?([a-z]{3,9})\.?[-/., ]*(\d{4}|\d{2})$/.exec(s);
  if (m) {
    const month = MONTHS.indexOf(m[2]!.slice(0, 3)) + 1, y = fullYear(m[3]!);
    if (!month) return [];
    const d = m[1] ? +m[1] : lastDay(y, month);
    return valid(y, month, d) ? [iso(y, month, d)] : [];
  }
  return [];
}
