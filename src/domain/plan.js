/* Plan (profile data) shape, starter templates, validation and pure mutations.

   @typedef {{kind: "bank"|"cash"|"card", id: string}} Via
   Banks, cash pots and cards are kept in the order the user puts them in (moveItem), and listed in it.
   Each can name its holder (`holder`: whose account it is); a cash pot or card with none is its bank's.

   @typedef {{id:string, name:string, note?:string, opening:number, holder?:string}} Bank
   @typedef {{id:string, name:string, active?:boolean, variable?:boolean, splits:{bank:string, amount:number}[], past?:object[]}} Income
              (variable: the amount differs each month — `splits` is the estimate; past: see versions.js)
   @typedef {{id:string, name:string, banks:string[], from:string, amount:number, holder?:string, past?:object[]}} Wallet
              (banks: the banks cash is taken out of, `from` the first of them; amount: a withdrawal planned
               every month — older plans only, 0 when there's none: cash comes in with Get cash)
   @typedef {{id:string, name:string, bank:string, note?:string, limit?:number, dueDay?:number, holder?:string}} Card
              (limit: credit limit; dueDay: day of the month the bill must be paid by)
   @typedef {{id:string, name:string, amount:number, via:Via, flow:"out"|"in"|"move", to?:string, active?:boolean, budget?:boolean,
              also?:Via[], startMonth?:string, day?:number, past?:object[]}} Template
              (budget: spent in several payments; also: other accounts a budget is paid from — what's
               left of it stays set aside in `via`)
   @typedef {{id:string, name:string, mode:"term"|"open", total:number, months?:number, monthly?:number,
              prepaid?:number, startMonth:string, via:Via, auto?:boolean, type?:"loan"|"lease"}} Installment
              (auto: deducted automatically — counts as paid once its due day passes; type: absent = an installment)
   @typedef {{ov:Object<string,{plan?:number, actual?:number|null, done?:boolean, removed?:boolean, via?:Via}>,
              extra:{id:string, name:string, amount:number, kind:string, id2:string, flow?:string}[],
              adjust:Object<string,number>, opening?:Object<string,number>, checked?:boolean,
              bills?:Object<string,{amount?:number, note?:string}>}} MonthState
              (opening: "bank:<id>" / "cash:<id>" → what was really there when the month started — the
               month starts from it whatever the month before hands across; adjust: older corrections, added
               to what's handed across; checked: the starting balances were looked at — no reminder;
               bills: card id → the bill due this month as the statement says (amount) and why (note))
   @typedef {{v:number, active:string, start:string,
              banks:Bank[], incomes:Income[], wallets:Wallet[], cards:Card[], templates:Template[], installments:Installment[],
              months:Object<string,MonthState>}} Plan
              (months are calendar months; everything recorded is in the month picked for it, whatever its date)
*/

import { uid } from "./ids";
import { billSet, billsIn, blankMonth, cardTotal, computeMonth, hasAccount, lines } from "./ledger";
import { currentMonthKey, isDateISO, isMonthKey, mDiff, nextM, prevM } from "./months";
import { N } from "./format";
import { normalizeLog } from "./history";
import { canApplyToOneMonth, pastBefore, versionAt, versionedChanges } from "./versions";

/* v6: the month a payment, transfer or income is in is the one picked for it, whatever its date.
   Months are calendar months: a month start day and months with their own dates (v5) are gone. */
export const PLAN_VERSION = 6;
export const PLAN_COLLECTIONS = ["banks", "incomes", "wallets", "cards", "templates", "installments"];
const MAX_ITEMS_PER_COLLECTION = 500;
/** Longest account holder name kept. */
export const HOLDER_MAX = 60;
const MAX_MONTHS = 600;

/* ---------------- starter templates ---------------- */

/** A minimal plan: one bank and one cash pot, nothing else. */
export function blankPlan(startMonth = currentMonthKey()) {
  const bank = { id: uid("bk"), name: "Main account", note: "", opening: 0 };
  return {
    v: PLAN_VERSION, active: startMonth, start: startMonth,
    banks: [bank], incomes: [],
    wallets: [{ id: uid("w"), name: "Cash", banks: [bank.id], from: bank.id, amount: 0 }],
    cards: [], templates: [], installments: [],
    months: { [startMonth]: blankMonth() },
  };
}

/** A generic example household so new users can see every feature in action. */
export function samplePlan(startMonth = currentMonthKey()) {
  const t = (name, amount, kind, id) => ({ id: uid("t"), name, amount, via: { kind, id }, flow: "out", active: true });
  const bk = { main: uid("bk"), bills: uid("bk"), sav: uid("bk") };
  const w = uid("w");
  const c = { groceries: uid("c"), subs: uid("c") };
  return {
    v: PLAN_VERSION, active: startMonth, start: startMonth,
    banks: [
      { id: bk.main, name: "Main current", note: "Salary account", opening: 0 },
      { id: bk.bills, name: "Bills account", note: "", opening: 0 },
      { id: bk.sav, name: "Savings", note: "Nothing is paid from here", opening: 50000 },
    ],
    incomes: [
      { id: uid("in"), name: "Primary job", active: true, splits: [{ bank: bk.main, amount: 250000 }, { bank: bk.bills, amount: 60000 }] },
      { id: uid("in"), name: "Side income", active: true, splits: [{ bank: bk.main, amount: 40000 }] },
    ],
    wallets: [{ id: w, name: "Daily cash", banks: [bk.main], from: bk.main, amount: 0 }],
    cards: [
      { id: c.groceries, name: "Everyday card", bank: bk.main, note: "" },
      { id: c.subs, name: "Subscriptions card", bank: bk.main, note: "Statement date 20th" },
    ],
    templates: [
      t("Supermarket", 25000, "card", c.groceries), t("Fuel", 15000, "card", c.groceries),
      t("Streaming", 3500, "card", c.subs), t("Broadband", 5000, "card", c.subs), t("Insurance", 12000, "card", c.subs),
      t("Rent", 80000, "bank", bk.main), t("Utilities", 15000, "bank", bk.bills), t("Mobile", 2500, "bank", bk.bills),
      { id: uid("t"), name: "To savings", amount: 20000, via: { kind: "bank", id: bk.main }, flow: "move", to: bk.sav, active: true },
      t("Vegetables & Fish", 15000, "cash", w), t("Transport", 8000, "cash", w), t("Other", 10000, "cash", w),
    ],
    installments: [
      { id: uid("i"), name: "Laptop", mode: "term", total: 240000, months: 12, startMonth, via: { kind: "card", id: c.groceries } },
      { id: uid("i"), name: "Land", mode: "open", total: 1500000, prepaid: 300000, monthly: 40000, startMonth, via: { kind: "bank", id: bk.main } },
    ],
    months: { [startMonth]: { ...blankMonth(), transfers: [ // cash for the month, taken out with Get cash
      { id: uid("tr"), from: { kind: "bank", id: bk.main }, to: { kind: "cash", id: w }, amount: 50000, date: startMonth + "-01" },
    ] } },
  };
}

export const PLAN_TEMPLATES = [
  { id: "blank", label: "Blank", description: "One bank and a cash pot. Add the rest yourself.", build: blankPlan },
  { id: "sample", label: "Example household", description: "Pre-filled with sample salaries, cards and installments.", build: samplePlan },
];

/* ---------------- validation (imports, data from storage) ---------------- */

const isObj = (v) => v !== null && typeof v === "object" && !Array.isArray(v);

/**
 * Normalise untrusted plan JSON (an import, or a row from storage).
 * Throws an Error with a user-facing message when the shape is unusable.
 * @returns {Plan}
 */
export function normalizePlan(raw) {
  if (!isObj(raw)) throw new Error("This file doesn't look like a money plan.");
  const out = { ...raw, v: PLAN_VERSION };
  for (const c of PLAN_COLLECTIONS) {
    const arr = raw[c] === undefined ? [] : raw[c];
    if (!Array.isArray(arr)) throw new Error(`"${c}" must be a list.`);
    if (arr.length > MAX_ITEMS_PER_COLLECTION) throw new Error(`Too many ${c} (max ${MAX_ITEMS_PER_COLLECTION}).`);
    if (arr.some((x) => !isObj(x) || typeof x.id !== "string" || !x.id)) throw new Error(`Every item in "${c}" needs an id.`);
    out[c] = arr.map((x) => ({ ...x, name: String(x.name ?? "").slice(0, 120) }));
  }
  const months = isObj(raw.months) ? raw.months : {};
  const keys = Object.keys(months).filter(isMonthKey);
  if (keys.length > MAX_MONTHS) throw new Error(`Too many months (max ${MAX_MONTHS}).`);
  out.months = {};
  for (const k of keys) {
    const M = isObj(months[k]) ? months[k] : {};
    out.months[k] = {
      ov: isObj(M.ov) ? M.ov : {},
      extra: Array.isArray(M.extra) ? M.extra.filter(isObj) : [],
      transfers: Array.isArray(M.transfers) ? M.transfers.filter((t) => isObj(t) && typeof t.id === "string" && isObj(t.to)) : [],
      adjust: isObj(M.adjust) ? M.adjust : {},
      ...countedOf(M),
    };
  }
  out.log = normalizeLog(raw.log);
  const fallback = keys.sort().at(-1) || currentMonthKey();
  out.active = isMonthKey(raw.active) ? raw.active : fallback;
  out.start = isMonthKey(raw.start) ? raw.start : out.active;
  delete out.monthStart; // v5 month starts: dropped, and everything stays in the month it's already in
  delete out.monthStarts;
  out.templates = out.templates.map((t) => cleanAlso(out, t));
  out.wallets = out.wallets.map(cleanWallet);
  for (const c of ["banks", "wallets", "cards"]) out[c] = out[c].map(cleanHolder);
  return out;
}

/** An account's holder: a name, tidied, or none at all. */
function cleanHolder(o) {
  if (o.holder === undefined) return o;
  const { holder, ...rest } = o;
  const name = typeof holder === "string" ? holder.trim().slice(0, HOLDER_MAX) : "";
  return name ? { ...rest, holder: name } : rest;
}

/** A cash pot's banks: a list of ids, once each (older plans have only `from`); `from` is the first. */
function cleanWallet(w) {
  const ids = [...(Array.isArray(w.banks) ? w.banks : []), w.from].filter((id) => typeof id === "string" && id);
  const banks = [...new Set(ids)].slice(0, 20);
  return { ...w, banks, from: banks[0] || "" };
}

/** The banks cash pot `w` is filled from that are still in the plan, its first one first. */
export function walletBanks(d, w) {
  const ids = Array.isArray(w.banks) && w.banks.length ? w.banks : w.from ? [w.from] : [];
  return ids.filter((id) => (d.banks || []).some((b) => b.id === id));
}

/** A stored month's starting balances and checked flag, well-formed, ready to spread into it. */
function countedOf(M) {
  const out = {};
  if (isObj(M.opening)) {
    const opening = {};
    for (const [k, v] of Object.entries(M.opening)) if (/^(bank|cash):./.test(k) && typeof v === "number" && isFinite(v)) opening[k] = v;
    if (Object.keys(opening).length) out.opening = opening;
  }
  if (M.checked === true) out.checked = true;
  if (isObj(M.bills)) {
    const bills = {};
    for (const [id, b] of Object.entries(M.bills)) {
      if (!isObj(b)) continue;
      const one = cleanBill(b);
      if (one) bills[id] = one;
    }
    if (Object.keys(bills).length) out.bills = bills;
  }
  return out;
}

const NOTE_MAX = 120;
/** A card bill as stored: an amount (0 or more, to the cent) and/or a note; null when neither. */
function cleanBill(b) {
  const out = {};
  if (typeof b.amount === "number" && isFinite(b.amount) && b.amount >= 0) out.amount = Math.round(b.amount * 100) / 100;
  if (typeof b.note === "string" && b.note.trim()) out.note = b.note.trim().slice(0, NOTE_MAX);
  return Object.keys(out).length ? out : null;
}

const VIA_KINDS = new Set(["bank", "cash", "card"]);
/** A budget's other accounts: well-formed, once each, not its own, only on budgets. */
function cleanAlso(d, t) {
  if (t.also === undefined) return t;
  const { also, ...rest } = t;
  if (!t.budget || !Array.isArray(also)) return rest;
  const seen = new Set([t.via ? t.via.kind + "|" + t.via.id : ""]);
  const kept = [];
  for (const v of also) {
    const k = isObj(v) && VIA_KINDS.has(v.kind) && typeof v.id === "string" ? v.kind + "|" + v.id : null;
    if (!k || seen.has(k) || kept.length >= 12) continue;
    seen.add(k);
    kept.push({ kind: v.kind, id: v.id });
  }
  return kept.length ? { ...rest, also: kept } : rest;
}

/* ---------------- mutations (all pure: return a new plan) ---------------- */

const monthOf = (d, mk) => d.months[mk] || blankMonth();
const withMonth = (d, mk, M) => ({ ...d, months: { ...d.months, [mk]: M } });

/** Set one field (plan / actual / done / removed) on a derived line for one month. */
export function setOverride(d, mk, lineKey, field, value) {
  const M = monthOf(d, mk);
  return withMonth(d, mk, { ...M, ov: { ...M.ov, [lineKey]: { ...(M.ov[lineKey] || {}), [field]: value } } });
}

/** Mark a line paid in one month with what was actually paid, how (this month only), and optionally when. */
export function markPaid(d, mk, lineKey, { actual, via, date }) {
  const M = monthOf(d, mk);
  const prev = M.ov[lineKey] || {};
  const next = { ...prev, done: true, actual };
  if (via && via.kind && via.id) next.via = { kind: via.kind, id: via.id };
  if (isDateISO(date)) next.paidOn = date;
  return withMonth(d, mk, { ...M, ov: { ...M.ov, [lineKey]: next } });
}

/**
 * Record a payment towards a line in one month — the whole amount, or one part of it.
 * A single payment that covers it (or `settle`s it) is stored as a plain paid line;
 * otherwise it's added to the line's parts, and the line counts as paid once the parts reach
 * the planned amount (or a part `settle`s it, e.g. the bill came in lower).
 * payment: {amount, via, date, settle?, note?}
 */
export function recordPayment(d, mk, lineKey, { amount, via, date, settle = false, note }) {
  const line = lines(d, mk).find((l) => l.key === lineKey);
  if (!line) throw new Error("That payment isn't in this month.");
  const M = monthOf(d, mk);
  const prev = M.ov[lineKey] || {};
  const parts = Array.isArray(prev.payments) ? [...prev.payments] : [];
  const due = line.actual != null ? Number(line.actual) : Number(line.plan) || 0; // an entered actual is the expected cost
  if (!line.budget && !parts.length && !(prev.done && prev.actual != null) && (settle || amount >= due - 0.005)) {
    return markPaid(d, mk, lineKey, { actual: amount, via, date }); // paid at once
  }
  if (!parts.length && prev.done && prev.actual != null) { // an earlier one-off payment becomes the first part
    parts.push({ id: uid("p"), amount: Number(prev.actual), via: { kind: line.kind, id: line.id }, ...(isDateISO(prev.paidOn) ? { date: prev.paidOn } : {}) });
  }
  const part = { id: uid("p"), amount };
  if (via && via.kind && via.id) part.via = { kind: via.kind, id: via.id };
  if (isDateISO(date)) part.date = date;
  if (note && String(note).trim()) part.note = String(note).trim().slice(0, 80);
  const { actual: _a, paidOn: _p, done: _d, ...rest } = prev;
  const next = { ...rest, payments: [...parts, part] };
  if (settle) next.done = true; // otherwise "paid" follows the total
  return withMonth(d, mk, { ...M, ov: { ...M.ov, [lineKey]: next } });
}

/** Remove one recorded part of a payment. */
export function removePayment(d, mk, lineKey, paymentId) {
  const M = monthOf(d, mk);
  const prev = M.ov[lineKey];
  if (!prev || !Array.isArray(prev.payments)) return d;
  const payments = prev.payments.filter((p) => p.id !== paymentId);
  const { payments: _p, done: _d, ...rest } = prev;
  const next = payments.length ? { ...rest, payments } : rest;
  return withMonth(d, mk, { ...M, ov: { ...M.ov, [lineKey]: next } });
}

/**
 * Before an item's payment method or auto-debit setting changes, pin the old
 * values onto past months and months already marked paid, so history keeps
 * showing how those payments were really made. Unpaid months follow the edit.
 */
export function pinPaidHistory(d, coll, before, after, today = currentMonthKey()) {
  const prefix = { templates: "t:", installments: "i:" }[coll];
  if (!prefix || !before || !before.via) return d;
  const viaChanged = JSON.stringify(before.via) !== JSON.stringify(after.via);
  const autoChanged = !!before.auto !== !!after.auto;
  if (!viaChanged && !autoChanged) return d;
  const key = prefix + before.id;
  let out = d;
  for (const mk of Object.keys(d.months)) {
    const line = lines(d, mk).find((l) => l.key === key);
    if (!line || !(mk < today || line.done)) continue;
    const ov = (d.months[mk].ov || {})[key] || {};
    if (viaChanged && !ov.via) out = setOverride(out, mk, key, "via", { kind: line.kind, id: line.id });
    if (autoChanged && line.done && ov.done === undefined) out = setOverride(out, mk, key, "done", true);
  }
  return out;
}

/**
 * Apply an edit to a monthly item or salary for a chosen span of months:
 *   "month"  — only `mk` (amount / payment method as overrides for that month)
 *   "future" — `mk` and every later month; earlier months keep the old values
 *   "all"    — every month, past ones included
 * Months already marked paid keep the payment method they were paid with.
 */
export function applyItemChange(d, coll, before, after, scope, mk) {
  const prefix = coll === "templates" ? "t:" : "s:";
  if (scope === "month") {
    if (!canApplyToOneMonth(coll, before, after)) throw new Error("Only amounts and payment methods can change for a single month.");
    let out = updateItem(d, coll, before.id, { name: after.name }); // renames apply everywhere
    if (coll === "templates") {
      const changed = versionedChanges(coll, before, after);
      if (changed.includes("amount")) out = setOverride(out, mk, prefix + before.id, "plan", after.amount);
      if (changed.includes("via")) out = setOverride(out, mk, prefix + before.id, "via", { ...after.via });
    } else {
      after.splits.forEach((sp, ix) => {
        if (sp.amount !== before.splits[ix].amount) out = setOverride(out, mk, prefix + before.id + ":" + ix, "plan", sp.amount);
      });
    }
    return out;
  }
  const pinned = coll === "templates" ? pinPaidHistory(d, coll, before, after, "") : d;
  const next = { ...after };
  if (scope === "future" && versionedChanges(coll, before, after).length) next.past = pastBefore(before, coll, mk);
  else if (scope === "all") delete next.past;
  return replaceItem(pinned, coll, next);
}

/** Remove a line from one month. One-offs are deleted; derived lines are hidden. */
export function removeLine(d, mk, lineKey) {
  const M = monthOf(d, mk);
  if (lineKey.startsWith("p:")) { // a part paid another way: "p:<line key>:<payment id>", maybe on a statement of another month
    const cut = lineKey.lastIndexOf(":");
    const part = lines(d, mk).find((l) => l.key === lineKey);
    return removePayment(d, (part && part.partOf && part.partOf.month) || mk, lineKey.slice(2, cut), lineKey.slice(cut + 1));
  }
  if (lineKey.startsWith("x:")) {
    const id = lineKey.slice(2);
    return withMonth(d, mk, { ...M, extra: (M.extra || []).filter((e) => e.id !== id) });
  }
  if (lineKey.startsWith("tx:") || lineKey.startsWith("ti:")) { // either side removes the whole transfer
    const id = lineKey.slice(3);
    return withMonth(d, mk, { ...M, transfers: (M.transfers || []).filter((t) => t.id !== id) });
  }
  if (lineKey.startsWith("w:") || lineKey.startsWith("wi:")) { // a planned cash withdrawal: out of the bank and the cash pot both
    const id = lineKey.slice(lineKey.indexOf(":") + 1);
    const ov = { ...M.ov };
    for (const k of ["w:" + id, "wi:" + id]) ov[k] = { ...(ov[k] || {}), removed: true };
    return withMonth(d, mk, { ...M, ov });
  }
  return setOverride(d, mk, lineKey, "removed", true);
}

/**
 * Add a one-off payment to a single month; `paid` records it as already paid (on `date`).
 * `maybe` makes it a what-if: counted in balances so you can see if it fits, until it's made real or removed.
 */
export function addOneOff(d, mk, { kind, targetId, name, amount, date, paid = false, maybe = false }) {
  const M = monthOf(d, mk);
  const item = { id: uid("x"), name: String(name).slice(0, 120), amount, kind, id2: targetId, flow: "out" };
  if (isDateISO(date)) item.date = date;
  if (maybe) { item.maybe = true; paid = false; }
  const ov = paid ? { ...M.ov, ["x:" + item.id]: { done: true, ...(isDateISO(date) ? { paidOn: date } : {}) } } : M.ov;
  return withMonth(d, mk, { ...M, ov, extra: [...(M.extra || []), item] });
}

/** Turn a what-if one-off into a planned payment. */
export function makeReal(d, mk, lineKey) {
  const M = monthOf(d, mk);
  const id = lineKey.slice(2);
  return withMonth(d, mk, { ...M, extra: (M.extra || []).map((e) => (e.id === id ? (({ maybe: _m, ...rest }) => rest)(e) : e)) });
}

/** The plan without any what-ifs (to compare balances with and without them). Memoised per plan object. */
const NO_MAYBE = new WeakMap();
export function withoutMaybes(d) {
  if (NO_MAYBE.has(d)) return NO_MAYBE.get(d);
  let changed = false;
  const months = {};
  Object.keys(d.months).forEach((k) => {
    const M = d.months[k];
    if ((M.extra || []).some((e) => e.maybe)) { changed = true; months[k] = { ...M, extra: M.extra.filter((e) => !e.maybe) }; }
    else months[k] = M;
  });
  const r = changed ? { ...d, months } : d;
  NO_MAYBE.set(d, r);
  return r;
}

/**
 * Record money moving between your accounts, or in from outside (`from` null).
 * from/to: {kind: "bank"|"cash"|"card", id}. Settled at once.
 * `for` ({month, key, label}, money from outside only): the payment it's money back for (see ledger.js).
 */
export function addTransfer(d, mk, { from, to, amount, date, note, for: link }) {
  const M = monthOf(d, mk);
  const t = { id: uid("tr"), from: from && from.kind && from.id ? { kind: from.kind, id: from.id } : null, to: { kind: to.kind, id: to.id }, amount };
  if (isDateISO(date)) t.date = date;
  if (note && String(note).trim()) t.note = String(note).trim().slice(0, 80);
  if (!t.from && link && isMonthKey(link.month) && typeof link.key === "string") t.for = { month: link.month, key: link.key, label: String(link.label || "").slice(0, 120) };
  return withMonth(d, mk, { ...M, transfers: [...(M.transfers || []), t] });
}

/**
 * Record money back for a payment — a refund, an insurance claim, someone paying you back. It lands in
 * `to` (a bank, cash pot or card) in month `mk`, and lowers what `line` (a payment in `forMonth`) cost.
 */
export const addMoneyBack = (d, mk, { to, amount, date, note, forMonth, line }) =>
  addTransfer(d, mk, { from: null, to, amount, date, note, for: { month: forMonth, key: line.key, label: line.label } });

/**
 * Pay a card from a bank: settles what's left of this month's card bill first
 * (in full or as a part, from any bank), and anything beyond that is paid ahead —
 * it lowers what the card bills next month.
 * Returns {plan, toBill, ahead}.
 */
export function payCard(d, mk, { cardId, bankId, amount, date }) {
  const bill = lines(d, mk).find((l) => l.key === "b:" + cardId);
  let plan = d, toBill = 0;
  if (!bill) { // no bank to bill: the card carries its own bill, and the payment settles that first
    const own = (computeMonth(d, mk).cards.find((c) => c.o.id === cardId) || {}).bill;
    toBill = own ? Math.min(amount, own.left) : 0;
    plan = addTransfer(plan, mk, { from: { kind: "bank", id: bankId }, to: { kind: "card", id: cardId }, amount, date });
    const ahead = Math.round((amount - toBill) * 100) / 100;
    return { plan, toBill, ahead: ahead > 0.005 ? ahead : 0 };
  }
  if (bill && !bill.done) {
    toBill = Math.min(amount, bill.remaining > 0.005 ? bill.remaining : 0);
    if (toBill > 0.005) plan = recordPayment(plan, mk, bill.key, { amount: toBill, via: { kind: "bank", id: bankId }, date });
    else toBill = 0;
  }
  const ahead = Math.round((amount - toBill) * 100) / 100;
  if (ahead > 0.005) plan = addTransfer(plan, mk, { from: { kind: "bank", id: bankId }, to: { kind: "card", id: cardId }, amount: ahead, date });
  return { plan, toBill, ahead: ahead > 0.005 ? ahead : 0 };
}

/** Make a month part of the chain (so balances carry into it) and track the latest one opened. */
export function openMonth(d, mk) {
  const months = d.months[mk] ? d.months : { ...d.months, [mk]: blankMonth() };
  const active = !d.active || mDiff(d.active, mk) > 0 ? mk : d.active;
  if (months === d.months && active === d.active) return d;
  return { ...d, active, months };
}

/** Open the month after `mk`, applying opening-balance corrections ("bank:id" → amount). */
export function rollInto(d, mk, adjustments) {
  const clean = {};
  Object.keys(adjustments || {}).forEach((k) => {
    const v = adjustments[k];
    if (typeof v === "number" && isFinite(v) && v !== 0) clean[k] = v;
  });
  const nk = nextM(mk);
  const opened = openMonth(d, nk);
  const nm = monthOf(opened, nk);
  return { ...withMonth(opened, nk, { ...nm, adjust: { ...(nm.adjust || {}), ...clean } }), active: nk };
}

/**
 * Each bank and cash pot at the start of month `mk`: what the month before hands across (`carried`),
 * what it really starts with (`opening`), and whether that was counted (`counted`) — e.g. after
 * interest, bank charges or money that came or went without being recorded.
 */
export function startBalances(d, mk) {
  const m = computeMonth(d, mk);
  const counted = (d.months[mk] && d.months[mk].opening) || {};
  const one = (kind) => (L) => {
    const key = kind + ":" + L.o.id;
    return { key, kind, o: L.o, carried: L.carried, opening: L.opening, counted: key in counted, diff: L.opening - L.carried };
  };
  return [...m.banks.map(one("bank")), ...m.wallets.map(one("cash"))];
}

const cents = (v) => Math.round(v * 100) / 100;

/**
 * Set what accounts really had when month `mk` started: `counted` maps "bank:<id>" / "cash:<id>" to
 * the amount, or to null to go back to what the month before hands across. Accounts left out of
 * `counted` stay as they are. Marks the month's starting balances as checked.
 */
export function setStartBalances(d, mk, counted) {
  const opened = openMonth(d, mk);
  const M = monthOf(opened, mk);
  const opening = { ...(M.opening || {}) };
  const adjust = { ...(M.adjust || {}) };
  for (const s of startBalances(opened, mk)) {
    if (!(s.key in (counted || {}))) continue;
    const v = counted[s.key];
    delete adjust[s.key]; // a counted balance replaces any older correction
    if (typeof v === "number" && isFinite(v)) opening[s.key] = cents(v);
    else delete opening[s.key];
  }
  const { opening: _o, ...rest } = M;
  return withMonth(opened, mk, { ...rest, adjust, ...(Object.keys(opening).length ? { opening } : {}), checked: true });
}

/** The starting balances of `mk` were looked at and match: no more reminder. */
export function markStartChecked(d, mk) {
  const opened = openMonth(d, mk);
  return withMonth(opened, mk, { ...monthOf(opened, mk), checked: true });
}

/** Whether month `mk`'s starting balances still need a look (it's started and nobody has checked them). */
export const needsStartCheck = (d, mk) => {
  const M = d.months[mk];
  const some = (o) => !!(o && Object.keys(o).length);
  return !!M && !M.checked && !some(M.opening) && !some(M.adjust) && !some(M.bills);
};

/**
 * Each card's bill in month `mk`: the statement it's for (`cycle`, its `statement` and pay-by `due`
 * dates — null when no statement falls due this month), what the plan works out (`planned`, from what's
 * recorded on the card), what you set from the statement (`set`: {amount?, note?} or null), what's to
 * pay (`amount`), whether the statement's month is in the plan (`known`), and what's still unpaid of
 * last month's bill (`unpaidBefore`). Cards with no statement due and nothing set are left out.
 */
export function cardBills(d, mk) {
  const pk = prevM(mk);
  const before = d.months[pk] ? computeMonth(d, pk).cards : [];
  return (d.cards || []).map((c) => {
    const dues = billsIn(c, mk);
    const set = billSet(d, mk, c.id);
    if (!dues.length && !set) return null;
    const last = dues[dues.length - 1] || null;
    const planned = dues.reduce((s, b) => s + cardTotal(d, b.cycle, c.id), 0);
    const prev = before.find((x) => x.o.id === c.id);
    return {
      key: "card:" + c.id, o: c, cycle: last ? last.cycle : null, statement: last ? last.statement : null, due: last ? last.due : null,
      planned, set, amount: set && set.amount !== undefined ? set.amount : planned,
      known: dues.length > 0 && dues.every((b) => !!d.months[b.cycle]),
      unpaidBefore: prev && prev.bill ? N(prev.bill.left) : 0,
    };
  }).filter(Boolean);
}

/**
 * Set cards' bills in month `mk` from their statements: `bills` maps a card id to {amount?, note?}
 * (amount: what the statement says to pay; note: why it differs), or to null to go back to the plan's
 * figure. Cards left out stay as they are.
 */
export function setCardBills(d, mk, bills) {
  const ids = Object.keys(bills || {});
  if (!ids.length) return d;
  const opened = openMonth(d, mk);
  const M = monthOf(opened, mk);
  const next = { ...(M.bills || {}) };
  for (const id of ids) {
    const b = bills[id] && isObj(bills[id]) ? cleanBill(bills[id]) : null;
    if (b) next[id] = b; else delete next[id];
  }
  const { bills: _b, ...rest } = M;
  return withMonth(opened, mk, { ...rest, ...(Object.keys(next).length ? { bills: next } : {}) });
}

export const addItem = (d, coll, item) => ({ ...d, [coll]: [...d[coll], item] });
export const updateItem = (d, coll, id, patch) => ({ ...d, [coll]: d[coll].map((x) => (x.id === id ? { ...x, ...patch } : x)) });
/** Swap in a complete new version of an item (fields it no longer has are dropped). */
export const replaceItem = (d, coll, item) => ({ ...d, [coll]: d[coll].map((x) => (x.id === item.id ? item : x)) });
export const removeItem = (d, coll, id) => ({ ...d, [coll]: d[coll].filter((x) => x.id !== id) });

/**
 * Move item `id` to position `to` in its list (0 = first), the rest keeping their order. The lists'
 * order is the user's: banks, cash pots and cards are listed in it everywhere.
 */
export function moveItem(d, coll, id, to) {
  const list = d[coll] || [];
  const from = list.findIndex((x) => x.id === id);
  const at = Math.max(0, Math.min(list.length - 1, Math.round(Number(to)) || 0));
  if (from < 0 || from === at) return d;
  const next = list.filter((x) => x.id !== id);
  next.splice(at, 0, list[from]);
  return { ...d, [coll]: next };
}

/**
 * Stop cash pot `id`'s planned monthly withdrawal from month `mk` on. Earlier months keep theirs; one
 * already ticked off in `mk` or later stays as cash taken out (a Get cash transfer) in its month.
 */
export function stopWithdrawals(d, id, mk) {
  const w = (d.wallets || []).find((x) => x.id === id);
  if (!w || !(N(w.amount) > 0)) return d;
  let next = { ...d, wallets: d.wallets.map((x) => (x.id === id ? { ...x, amount: 0, past: pastBefore(x, "wallets", mk) } : x)) };
  for (const k of Object.keys(d.months || {}).filter((k) => k >= mk).sort()) {
    const M = d.months[k], o = M && M.ov && M.ov["w:" + id];
    if (!o) continue;
    const { ["w:" + id]: _w, ["wi:" + id]: _wi, ...ov } = M.ov;
    next = withMonth(next, k, { ...M, ov });
    if (!o.done || o.removed) continue;
    const at = versionAt(w, k);
    const amount = o.actual != null ? N(o.actual) : o.plan !== undefined ? N(o.plan) : N(at.amount);
    const bank = o.via && o.via.kind === "bank" && o.via.id ? o.via.id : at.from;
    if (amount > 0) next = addTransfer(next, k, { from: { kind: "bank", id: bank }, to: { kind: "cash", id }, amount, date: o.paidOn });
  }
  return next;
}

/**
 * Add or update cash pot `item` (from Setup). Its planned withdrawal, if it has one, stays as it was
 * unless `stop`: then it stops from month `mk` on (stopWithdrawals).
 */
export function saveWallet(d, item, mk, { stop = false } = {}) {
  const exists = (d.wallets || []).some((x) => x.id === item.id);
  const next = exists && stop ? stopWithdrawals(d, item.id, mk) : d;
  const kept = next.wallets.find((x) => x.id === item.id);
  const { past: _p, ...rest } = item;
  const w = cleanWallet({ ...rest, amount: kept ? N(kept.amount) : 0, ...(kept && kept.past ? { past: kept.past } : {}) });
  return exists ? replaceItem(next, "wallets", w) : addItem(next, "wallets", w);
}

/** Month keys to show in the month rail: every opened month plus the next one. */
export function monthRail(d, viewing) {
  const ks = Object.keys(d.months).sort();
  const s = new Set(ks);
  if (ks.length) s.add(nextM(ks[ks.length - 1]));
  s.add(viewing); s.add(nextM(viewing));
  return [...s].sort();
}

/** How many other items reference a bank / cash pot / card (to warn before deleting it). */
export function usageOf(d, coll, id) {
  const via = (kind) => (x) => x.via && x.via.kind === kind && x.via.id === id;
  if (coll === "banks") {
    return d.incomes.filter((i) => (i.splits || []).some((s) => s.bank === id)).length
      + d.wallets.filter((w) => walletBanks(d, w).includes(id)).length
      + d.cards.filter((c) => c.bank === id).length
      + d.templates.filter((t) => via("bank")(t) || t.to === id).length
      + d.installments.filter(via("bank")).length;
  }
  if (coll === "wallets") return d.templates.filter(via("cash")).length + d.installments.filter(via("cash")).length;
  if (coll === "cards") return d.templates.filter(via("card")).length + d.installments.filter(via("card")).length;
  return 0;
}

/** Human label for a payment method ("Card · Everyday card"). */
export function viaLabel(d, via) {
  if (!via || !via.kind) return "—";
  const list = via.kind === "card" ? d.cards : via.kind === "cash" ? d.wallets : d.banks;
  const name = (list.find((x) => x.id === via.id) || {}).name || "missing";
  return ({ bank: "Bank", cash: "Cash", card: "Card" })[via.kind] + " · " + name;
}

/**
 * How line `key` was paid most recently, newest first (up to `n`, at most once each), looking back from
 * month `mk` (itself included) — the methods to offer first when paying it again. When it has none yet,
 * the methods used for anything recently.
 */
export function recentVias(d, key, mk, n = 3) {
  const out = [];
  const add = (v) => {
    if (out.length < n && v && v.kind && v.id && hasAccount(d, v) && !out.some((x) => x.kind === v.kind && x.id === v.id)) out.push({ kind: v.kind, id: v.id });
  };
  const months = Object.keys(d.months || {}).filter((k) => k <= mk).sort().reverse().slice(0, 12);
  for (const k of months) {
    const M = d.months[k];
    const ov = (M.ov || {})[key] || {};
    const pays = Array.isArray(ov.payments) ? ov.payments.filter((p) => p && p.via) : [];
    pays.slice().sort((a, b) => String(b.date || "").localeCompare(String(a.date || ""))).forEach((p) => add(p.via));
    if (ov.done && ov.via) add(ov.via);
  }
  if (out.length) return out;
  // nothing yet for this one: what's been paid with lately
  const paid = months.slice(0, 2).flatMap((k) => lines(d, k)).filter((l) => l.flow === "out" && l.kind && (l.done || l.origin === "part") && !l.maybe && l.origin !== "bill")
    .sort((a, b) => String(b.date || "").localeCompare(String(a.date || "")));
  paid.forEach((l) => add({ kind: l.kind, id: l.id }));
  return out;
}

/** The first month this plan covers (balances start there). */
export const firstMonth = (d) => Object.keys(d.months).sort()[0] || d.start || d.active;

/** Months ensureMonthsThrough(d, mk) would add, oldest first (empty when `mk` is already part of the plan). */
export const monthsToOpen = (d, mk) => Object.keys(ensureMonthsThrough(d, mk).months).filter((k) => !d.months[k]).sort();

/**
 * Make sure `mk` and every month between the last opened month and `mk`
 * exist, so balances carry into it. Doesn't move `active` (the default view).
 */
export function ensureMonthsThrough(d, mk) {
  const keys = Object.keys(d.months).sort();
  const months = { ...d.months };
  let k = keys.length ? keys[keys.length - 1] : mk;
  if (!months[k]) months[k] = blankMonth();
  while (mDiff(k, mk) > 0) { k = nextM(k); if (!months[k]) months[k] = blankMonth(); }
  if (!months[mk]) months[mk] = blankMonth(); // a gap inside the range
  return Object.keys(months).length === keys.length ? d : { ...d, months };
}
