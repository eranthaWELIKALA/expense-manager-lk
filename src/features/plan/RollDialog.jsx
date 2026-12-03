import React, { useMemo, useState } from "react";
import { Button, EmptyState, Modal } from "../../components/ui";
import { dayMonthLabel, fmt, lines, mLabel, mShort, nextM, startBalances, statementName } from "../../domain";
import { Pager } from "../../components/ui";
import { useTabbedList } from "../../hooks/useListView";
import { BALANCE_TAB_FILTERS, BalanceBar, BalanceInputs, balanceGroups, countedFrom, countedValues } from "./StartBalancesDialog";

/**
 * Confirm moving into next month, with what each account really has to start it with (optional).
 * onConfirm(counted) — "bank:<id>" → amount, as StartBalancesDialog saves it.
 */
export function RollDialog({ plan, monthKey, onClose, onConfirm }) {
  const nk = nextM(monthKey);
  const rows = useMemo(() => startBalances(plan, nk), [plan, nk]);
  const [vals, setVals] = useState(() => countedValues(rows));
  // card statements whose bill falls next month
  const bills = lines(plan, nk).filter((l) => l.origin === "bill" && Number(l.plan) > 0.005)
    .map((l) => ({ o: plan.cards.find((c) => "b:" + c.id === l.key) || { id: l.key, name: l.label }, due: l.plan, date: l.date, cycle: l.cycle }));
  const bankName = (id) => (plan.banks.find((b) => b.id === id) || {}).name;
  const t = useTabbedList(balanceGroups(rows, bills.map((x) => ({ ...x, key: "b:" + x.o.id }))), {
    filters: { ...BALANCE_TAB_FILTERS, bills: [] }, pageSize: 8, text: (x) => x.o.name,
  });
  const { list } = t;

  return (
    <Modal
      title={"Move into " + mLabel(nk)}
      description={`Balances roll over on their own. This is what ${mLabel(monthKey)} hands across.`}
      onClose={onClose}
      footer={<>
        <Button onClick={onClose}>Cancel</Button>
        <Button variant="primary" onClick={() => onConfirm(countedFrom(rows, vals))}>Open {mShort(nk)}</Button>
      </>}
    >
      <BalanceBar t={t} label="Accounts" />
      {t.tab === "bills" ? <>
        <div className="cl" style={{ padding: "10px 0 4px" }}>Card bills landing in {mShort(nk)}</div>
        {list.rows.map((x) => (
          <div className="crry" key={x.o.id}>
            <div className="nm">{x.o.name}<small>{x.cycle ? statementName(x.cycle) + " · " : ""}debits {bankName(x.o.bank)}{x.date ? " · due " + dayMonthLabel(x.date) : ""}</small></div>
            <span className="n" style={{ fontSize: 13, fontWeight: 600 }}>{fmt(x.due)}</span>
          </div>
        ))}
      </> : <>
        <div className="cl" style={{ padding: "10px 0 4px" }}>Balances brought forward</div>
        <BalanceInputs rows={list.rows} vals={vals} onChange={setVals} monthKey={nk}
          note={(s) => (s.kind === "cash" ? "" : "bank · ") + "closes at " + fmt(s.carried)} />
        <p className="mut" style={{ fontSize: 12.5, padding: "8px 0 0", margin: 0 }}>
          Already know what's really there? Enter it, and {mLabel(nk)} starts from that. You can also do this later from Starting balances.
        </p>
      </>}
      <Pager view={list} noun={t.tab === "bills" ? "cards" : t.tab === "cash" ? "cash pots" : "banks"} />
      {bills.length === 0 && <EmptyState>No card charges to bill forward.</EmptyState>}
      <p className="mut" style={{ fontSize: 12.5, padding: "12px 0 0", margin: 0 }}>
        Salaries, recurring items and live installments are added to {mShort(nk)} automatically.
      </p>
    </Modal>
  );
}
