import React, { useEffect, useMemo, useRef, useState } from "react";
import { Button, Modal, MoneyInput } from "../../components/ui";
import { fmt, mLabel, parseAmount, prevM, startBalances } from "../../domain";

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

/**
 * Check where month `monthKey` starts: what each bank and cash pot really had, against what the month
 * before hands across. Differences (interest, bank charges, money not recorded) become corrections.
 * focus: an account key ("bank:<id>") to start in. onSave(counted) — see countedFrom.
 */
export function StartBalancesDialog({ plan, monthKey, focus, onSave, onClose }) {
  const rows = useMemo(() => startBalances(plan, monthKey), [plan, monthKey]);
  const [vals, setVals] = useState(() => countedValues(rows));
  const box = useRef(null);
  const prev = prevM(monthKey);
  const fromPrev = !!plan.months[prev];

  useEffect(() => { // after the dialog has focused its first box
    if (!focus) return undefined;
    const t = setTimeout(() => box.current?.querySelector(`[data-k="${focus}"]`)?.focus(), 0);
    return () => clearTimeout(t);
  }, [focus]);

  const note = (s) => (fromPrev ? "carried from " + mLabel(prev) : s.kind === "bank" ? "opening balance in Setup" : "nothing carried in");

  return (
    <Modal
      title={"Starting balances · " + mLabel(monthKey)}
      description={`What each account really had when ${mLabel(monthKey)} started — check your bank app or statement.`
        + " If interest, charges or anything you didn't record changed it, the difference shows as a correction at the top of the account."}
      onClose={onClose}
      footer={<>
        <Button onClick={onClose}>Cancel</Button>
        <Button variant="primary" onClick={() => onSave(countedFrom(rows, vals))}>Save balances</Button>
      </>}
    >
      <div ref={box}>
        <div className="crry crry-h" aria-hidden><span className="nm">Account</span><span>Expected</span><span>Really there</span></div>
        <BalanceInputs rows={rows} vals={vals} onChange={setVals} note={note} monthKey={monthKey} />
        <p className="mut" style={{ fontSize: 12.5, padding: "12px 0 0", margin: 0 }}>
          Leave a box empty to go with what's expected. Later months carry on from the balances you enter.
        </p>
      </div>
    </Modal>
  );
}
