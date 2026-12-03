import React, { useEffect, useMemo, useRef, useState } from "react";
import { Button, ListBar, Modal, MoneyInput, NoMatch, Pager, Picker, Tabs, TextInput } from "../../components/ui";
import { useTabbedList } from "../../hooks/useListView";
import { cardBills, fmt, mLabel, parseAmount, prevM, startBalances } from "../../domain";
import { billFrom, billWhere } from "./CardBillDialog";

/** How a counted balance compares with what was expected, in words. */
export const diffText = (diff) =>
  Math.abs(diff) < 0.005 ? "Matches" : `${fmt(Math.abs(diff))} ${diff > 0 ? "more" : "less"} than expected`;

/** The boxes' starting values: what was counted, else empty (go with what's handed across). */
export const countedValues = (rows) => Object.fromEntries(rows.map((s) => [s.key, s.counted ? String(s.opening) : ""]));

/**
 * What to save from the boxes: "bank:<id>" → the amount typed, or null where a counted balance was
 * cleared. Accounts left untouched are left out, so they stay as they are.
 */
export function countedFrom(rows, vals) {
  const out = {};
  rows.forEach((s) => {
    const v = parseAmount(vals[s.key]);
    if (v === null) { if (s.counted) out[s.key] = null; return; }
    if (!s.counted || Math.abs(v - s.opening) >= 0.005) out[s.key] = v;
  });
  return out;
}

/** A starting balance that's been counted, and isn't what was expected. */
const isOff = (s) => s.counted && Math.abs(s.opening - s.carried) >= 0.005;
/* Filters go by what's saved, not what's being typed, so a row never vanishes mid-entry. */
const BALANCE_FILTERS = [
  { value: "unchecked", label: "Not entered yet", test: (s) => !s.counted },
  { value: "checked", label: "Entered", test: (s) => s.counted },
  { value: "off", label: "Not what was expected", test: isOff },
];
const BILL_FILTERS = [
  { value: "plan", label: "The plan's figure", test: (b) => !b.set },
  { value: "set", label: "Set from the statement", test: (b) => !!b.set },
];
/** The banks, cash pots and (optionally) card bills, as tabs of `useTabbedList`. */
export const balanceGroups = (rows, bills = []) => [
  { value: "bank", label: "Banks", rows: rows.filter((s) => s.kind === "bank") },
  { value: "cash", label: "Cash", rows: rows.filter((s) => s.kind === "cash") },
  { value: "bills", label: "Card bills", rows: bills },
];
export const BALANCE_TAB_FILTERS = { bank: BALANCE_FILTERS, cash: BALANCE_FILTERS, bills: BILL_FILTERS };

/** The tabs, search box and filter over a dialog's balances (`t`: useTabbedList), and "nothing matches". */
export function BalanceBar({ t, label }) {
  const { list } = t;
  return (
    <>
      <ListBar view={list} search={"Search " + (t.tab === "bills" ? "cards" : t.tab === "cash" ? "cash pots" : "banks")} minSearch={4}
        tabs={t.tabs.length > 1 && <Tabs label={label} value={t.tab} onChange={t.setTab} tabs={t.tabs} />}>
        {t.rows.length > 1 && t.filters.length > 0 && (
          <Picker label="Show" value={t.status} onChange={t.setStatus} options={[{ value: "all", label: "All" }, ...t.filters.map(({ value, label }) => ({ value, label }))]} />
        )}
      </ListBar>
      {list.total === 0 && t.rows.length > 0 && <NoMatch query={list.query} onClear={() => { list.setQuery(""); t.setStatus("all"); }} />}
    </>
  );
}

/**
 * One row per bank and cash pot: what's expected (`note` says where it comes from), a box for what
 * was really there, and how the two compare. rows: startBalances(plan, mk).
 */
export function BalanceInputs({ rows, vals, onChange, note, monthKey }) {
  return rows.map((s) => {
    const v = parseAmount(vals[s.key]);
    const diff = v === null ? null : v - s.carried;
    return (
      <div className="crry" key={s.key}>
        <div className="nm">
          {s.o.name}
          <small>{s.kind === "cash" ? "cash on hand · " : ""}{note(s)}</small>
          {diff !== null && <small className={"df " + (Math.abs(diff) < 0.005 ? "eq" : diff > 0 ? "up" : "down")}>{diffText(diff)}</small>}
        </div>
        <span className="n" style={{ fontSize: 13, fontWeight: 600 }}>{fmt(s.carried)}</span>
        <MoneyInput allowNegative data-k={s.key} placeholder="counted"
          aria-label={`${s.o.name}: balance at the start of ${mLabel(monthKey)}`}
          title="What was really there — leave it empty to go with what's expected"
          value={vals[s.key] ?? ""} onChange={(x) => onChange({ ...vals, [s.key]: x })} />
      </div>
    );
  });
}

/** The bill boxes' starting values: what was set from the statement, else empty (the plan's figure). */
const billValues = (bills) => Object.fromEntries(bills.map((b) => [b.o.id, {
  amount: b.set && b.set.amount !== undefined ? String(b.set.amount) : "", note: (b.set && b.set.note) || "",
}]));

/** A set bill as it's stored ({amount?, note?}), or null. */
const stored = (set) => (set ? { ...(set.amount !== undefined ? { amount: set.amount } : {}), ...(set.note ? { note: set.note } : {}) } : null);

/**
 * What to save from the bill boxes: card id → {amount?, note?}, or null where a set bill was cleared;
 * cards left as they were are left out. Here an amount typed is always kept, even one the same as the plan's.
 */
export function billsFrom(bills, vals) {
  const out = {};
  bills.forEach((b) => {
    const typed = vals[b.o.id] || { amount: "", note: "" };
    const next = billFrom({ ...b, known: false }, typed.amount, typed.note);
    if (JSON.stringify(next) !== JSON.stringify(stored(b.set))) out[b.o.id] = next;
  });
  return out;
}

/**
 * One row per card with a bill this month: the statement it's for, the plan's figure ("—" when the
 * statement's month isn't in the plan), a box for what the statement says to pay, and a note once
 * there's an amount (or a note already). rows: cardBills(plan, mk).
 */
function BillInputs({ plan, bills, vals, onChange, monthKey }) {
  return bills.map((b) => {
    const typed = vals[b.o.id] || { amount: "", note: "" };
    const set = (patch) => onChange({ ...vals, [b.o.id]: { ...typed, ...patch } });
    const v = parseAmount(typed.amount);
    const diff = v !== null && b.known ? v - b.planned : null;
    return (
      <div className="crry-g" key={b.key}>
        <div className="crry">
          <div className="nm">
            {b.o.name}
            <small>{billWhere(plan, b)}</small>
            {diff !== null && <small className={"df " + (Math.abs(diff) < 0.005 ? "eq" : diff > 0 ? "up" : "down")}>{diffText(diff).replace("expected", "the plan")}</small>}
          </div>
          <span className="n" style={{ fontSize: 13, fontWeight: 600 }}>{b.known ? fmt(b.planned) : "—"}</span>
          <MoneyInput data-k={b.key} placeholder="statement"
            aria-label={`${b.o.name}: bill to pay in ${mLabel(monthKey)}`}
            title="What the statement says to pay — leave it empty to go with the plan"
            value={typed.amount} onChange={(x) => set({ amount: x })} />
        </div>
        {(typed.amount !== "" || typed.note !== "") && (
          <TextInput className="crry-note" maxLength={120} aria-label={`${b.o.name}: note`}
            placeholder="Note — e.g. includes interest, or what was left unpaid last month"
            value={typed.note} onChange={(e) => set({ note: e.target.value })} />
        )}
      </div>
    );
  });
}

/**
 * Check where month `monthKey` starts: what each bank and cash pot really had, against what the month
 * before hands across, and what each card's statement says to pay this month. Differences (interest,
 * bank charges, money not recorded) become corrections. focus: an account key ("bank:<id>") to start in.
 * onSave({counted, bills}) — see countedFrom and billsFrom.
 */
export function StartBalancesDialog({ plan, monthKey, focus, onSave, onClose }) {
  const rows = useMemo(() => startBalances(plan, monthKey), [plan, monthKey]);
  const [vals, setVals] = useState(() => countedValues(rows));
  const bills = useMemo(() => cardBills(plan, monthKey), [plan, monthKey]);
  const [billVals, setBillVals] = useState(() => billValues(bills));
  const box = useRef(null);
  const prev = prevM(monthKey);
  const fromPrev = !!plan.months[prev];
  const t = useTabbedList(balanceGroups(rows, bills), {
    initial: focus ? focus.split(":")[0] : null, filters: BALANCE_TAB_FILTERS, pageSize: 8,
    text: (x) => x.o.name + " " + (x.kind || "card"),
  });
  const { list } = t;

  useEffect(() => { // open on the account asked for: its page, then its box (after the dialog has focused its first one)
    if (!focus) return undefined;
    list.show((x) => x.key === focus);
    const id = setTimeout(() => box.current?.querySelector(`[data-k="${focus}"]`)?.focus(), 0);
    return () => clearTimeout(id);
  }, [focus]); // eslint-disable-line react-hooks/exhaustive-deps

  const note = (s) => (fromPrev ? "carried from " + mLabel(prev) : s.kind === "bank" ? "opening balance in Setup" : "nothing carried in");

  return (
    <Modal
      title={"Starting balances · " + mLabel(monthKey)}
      description={`What each account really had when ${mLabel(monthKey)} started — check your bank app or statement.`
        + " If interest, charges or anything you didn't record changed it, the difference shows as a correction at the top of the account."}
      onClose={onClose}
      footer={<>
        <Button onClick={onClose}>Cancel</Button>
        <Button variant="primary" onClick={() => onSave({ counted: countedFrom(rows, vals), bills: billsFrom(bills, billVals) })}>Save</Button>
      </>}
    >
      <div ref={box}>
        <BalanceBar t={t} label="Accounts" />
        {t.tab === "bills" ? <>
          {list.rows.length > 0 && <div className="crry crry-h" aria-hidden><span className="nm">Card bills to pay in {mLabel(monthKey)}</span><span>Plan</span><span>Statement</span></div>}
          <BillInputs plan={plan} bills={list.rows} vals={billVals} onChange={setBillVals} monthKey={monthKey} />
        </> : <>
          {list.rows.length > 0 && <div className="crry crry-h" aria-hidden><span className="nm">{t.tab === "cash" ? "Cash pot" : "Bank"}</span><span>Expected</span><span>Really there</span></div>}
          <BalanceInputs rows={list.rows} vals={vals} onChange={setVals} note={note} monthKey={monthKey} />
        </>}
        <Pager view={list} noun={t.tab === "bills" ? "cards" : t.tab === "cash" ? "cash pots" : "banks"} />
        <p className="mut" style={{ fontSize: 12.5, padding: "12px 0 0", margin: 0 }}>
          Leave a box empty to go with what's expected. Later months carry on from the balances you enter.
          {bills.length > 0 && " A card bill can also be set later with Set bill on the card."}
          {t.tabs.length > 1 && " What you enter on each tab is saved together."}
        </p>
      </div>
    </Modal>
  );
}
