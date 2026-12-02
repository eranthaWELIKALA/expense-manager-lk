/* Month keys are "YYYY-MM" strings. All helpers are pure. */

export const MONTH_NAMES = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

const MONTH_KEY_RE = /^\d{4}-(0[1-9]|1[0-2])$/;

export const isMonthKey = (k) => typeof k === "string" && MONTH_KEY_RE.test(k);
export const mkey = (y, m) => y + "-" + String(m).padStart(2, "0");
export const pm = (k) => ({ y: +String(k).split("-")[0], m: +String(k).split("-")[1] });
export const nextM = (k) => { const { y, m } = pm(k); return m === 12 ? mkey(y + 1, 1) : mkey(y, m + 1); };
export const prevM = (k) => { const { y, m } = pm(k); return m === 1 ? mkey(y - 1, 12) : mkey(y, m - 1); };
export const mLabel = (k) => { const { y, m } = pm(k); return MONTH_NAMES[m - 1] + " " + y; };
export const mShort = (k) => { const { y, m } = pm(k); return MONTH_NAMES[m - 1] + " " + String(y).slice(2); };
export const mDiff = (a, b) => { const A = pm(a), B = pm(b); return (B.y - A.y) * 12 + (B.m - A.m); };

export const currentMonthKey = (date = new Date()) => mkey(date.getFullYear(), date.getMonth() + 1);

/* Dates are "YYYY-MM-DD" strings (local calendar days, no time zone). */
const DATE_RE = /^(\d{4})-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
const pad2 = (n) => String(n).padStart(2, "0");

export const todayISO = (date = new Date()) => `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;

/** A real calendar date (rejects 2026-02-30). */
export const isDateISO = (s) => {
  const m = DATE_RE.exec(String(s));
  if (!m) return false;
  const d = new Date(+m[1], +m[2] - 1, +m[3]);
  return d.getMonth() === +m[2] - 1 && d.getDate() === +m[3];
};

export const monthOfDate = (s) => String(s).slice(0, 7);
export const dayOfDate = (s) => +String(s).slice(8, 10);

/** "12 Oct" */
export const dayMonthLabel = (s) => dayOfDate(s) + " " + MONTH_NAMES[+String(s).slice(5, 7) - 1];

/** 1 → "1st", 22 → "22nd" */
export const ordinal = (n) => {
  const v = n % 100;
  return n + (v >= 11 && v <= 13 ? "th" : ({ 1: "st", 2: "nd", 3: "rd" })[n % 10] || "th");
};

/** Date in `mk` for a day-of-month, clamped to the month's length (31st → 30 Nov). */
export const dateInMonth = (mk, day) => {
  const { y, m } = pm(mk);
  const last = new Date(y, m, 0).getDate();
  return mk + "-" + pad2(Math.min(Math.max(1, day || 1), last));
};

/** The ISO date `n` days after `s`. */
export const addDays = (s, n) => {
  const [y, m, d] = String(s).split("-").map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + n));
  return `${t.getUTCFullYear()}-${pad2(t.getUTCMonth() + 1)}-${pad2(t.getUTCDate())}`;
};

/* ---------------- months ----------------
   Every month is a calendar month. What's in it is what was recorded in it: the month is picked when
   a payment, transfer or income is recorded, whatever its date (the salary can come early, so spending
   on 28 Nov can be December's). The date is kept as when it happened. */

/** First and last day of month `mk`. */
export const monthRange = (mk) => ({ from: mk + "-01", to: dateInMonth(mk, 31) });

/**
 * A date to start a form on, for something recorded in month `mk`: today when that's this month or the
 * one either side of it (spending before the salary is often next month's), otherwise the month's 1st.
 */
export const defaultDateFor = (mk, today = todayISO()) => (Math.abs(mDiff(monthOfDate(today), mk)) <= 1 ? today : mk + "-01");

/** Months `from` to `to`, oldest first (empty when `to` is before `from`). */
export function monthsBetween(from, to) {
  const out = [];
  for (let k = from; k <= to; k = nextM(k)) out.push(k);
  return out;
}
