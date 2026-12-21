import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Banner, Button, SplitStat, StatCard } from "../../components/ui";
import { useProfile } from "../../contexts/ProfileContext";
import { useToast } from "../../contexts/ToastContext";
import { useConfirm } from "../../contexts/ConfirmContext";
import { useViewMonth } from "../../hooks/useViewMonth";
import {
  computeMonth, fmt, lines, mLabel, mShort, nextM, prevM, monthRail,
  N, isPayable, setOverride, markPaid, removeLine, addOneOff, addItem, openMonth, rollInto, ensureMonthsThrough, dayMonthLabel,
  addTransfer, addMoneyBack, payCard, makeReal, withoutMaybes, viaLabel, firstMonth, instType,
  currentMonthKey, setStartBalances, startBalances, markStartChecked, needsStartCheck, setCardBills,
} from "../../domain";
import { NewExpenseModal, RecordPaymentModal } from "../editors/ExpenseModal";
import { TransferModal } from "../editors/TransferModal";
import { MonthNav } from "./MonthNav";
import { AccountList } from "./AccountList";
import { AccountDetail } from "./AccountDetail";
import { isOpen, monthAccounts, todoOf } from "./accounts";
import { RollDialog } from "./RollDialog";
import { StartBalancesDialog } from "./StartBalancesDialog";
import { CardBillDialog } from "./CardBillDialog";
import { PayDialog } from "./PayDialog";
import { IncomeReceivedModal, PickItemModal } from "./ActionModals";
import { useItemEditor } from "../editors/useItemEditor";
import { useUndo } from "../history/useUndo";
import { usePayments } from "./usePayments";
import { PaymentsDialog } from "../budgets/PaymentsDialog";
import { revealTop } from "./reveal";

/** Where a monthly item paid however you choose sits until it's paid: no account yet. */
const ANY_ACCOUNT = { key: "choose", kind: "choose", name: "any account" };

const PICK = {
  templates: { title: "Change a monthly item", describe: (x) => fmt(x.amount) },
  incomes: { title: "Change a salary", describe: (x) => (x.variable ? "≈ " : "") + fmt((x.splits || []).reduce((s, p) => s + N(p.amount), 0)) },
  installments: { title: "Change an installment", describe: (x) => fmt(x.total) },
};

export default function MonthPage() {
  const { data: plan, update, canEdit } = useProfile();
  const [mk, setMonth] = useViewMonth();
  const [rolling, setRolling] = useState(false);
  const [adding, setAdding] = useState(null); // "record" | "new" | "maybe" | "transfer" | "back" | {payCard: id}
  const [hideMaybes, setHideMaybes] = useState(false); // compare balances without the what-ifs
  const [paying, setPaying] = useState(null); // {month, key}: the line being paid (usually in the month on screen)
  const [viewing, setViewing] = useState(null); // {month, key}: the line whose payments are open
  const [modal, setModal] = useState(null); // Actions menu: "income" | "edit:<coll>"
  const [balancing, setBalancing] = useState(null); // {focus?: account key}: the starting balances dialog
  const [billing, setBilling] = useState(null); // card id: setting its bill this month from the statement
  const [selected, setSelected] = useState(null); // account key ("bank:<id>" …) or "open"; null = first account
  const [openOnly, setOpenOnly] = useState(false);
  const [hideAuto, setHideAuto] = useState(false); // "To do": leave out automatic deductions
  const [reveal, setReveal] = useState(0); // counts picks in the account list: each brings the account's panel into view
  const panelRef = useRef(null);
  const pickAccount = (key) => { setSelected(key); setReveal((n) => n + 1); };
  useEffect(() => { if (reveal) revealTop(panelRef.current); }, [reveal]);
  const editor = useItemEditor({ startMonth: mk });
  const undo = useUndo();
  const navigate = useNavigate();

  const onAction = (a) => {
    if (a === "undo") undo(0);
    else if (a === "history") navigate("../history");
    else if (a === "move") setRolling(true);
    else if (a === "maybe") setAdding("maybe");
    else if (a === "back") setAdding("back");
    else if (a === "balances") setBalancing({});
    else setModal(a);
  };
  const toast = useToast();
  const confirm = useConfirm();

  const month = useMemo(() => computeMonth(hideMaybes ? withoutMaybes(plan) : plan, mk), [plan, mk, hideMaybes]);
  const pills = useMemo(() => monthRail(plan, mk), [plan, mk]);

  const opened = !!plan.months[mk];

  const { confirmNewMonths, pay, removePart } = usePayments(mk);

  const startMonth = async () => {
    if (!(await confirmNewMonths(mk))) return;
    update((d) => openMonth(ensureMonthsThrough(d, mk), mk), { label: `Started ${mLabel(mk)}` });
    toast.success(`${mLabel(mk)} started.`);
  };

  const actions = canEdit && opened ? {
    set: (key, field, value) => {
      const line = month.ls.find((l) => l.key === key);
      const name = line ? line.label : "Item";
      const what = field === "done" ? (value ? "marked paid" : "marked unpaid")
        : `${field === "plan" ? "planned" : "actual"} ${value === null ? "cleared" : "set to " + fmt(value)}`;
      update((d) => setOverride(d, mk, key, field, value), { label: `${name} — ${what} in ${mShort(mk)}`, group: `set:${mk}:${key}:${field}` });
    },
    pay: (key) => setPaying({ month: mk, key }),
    keep: (key) => {
      const line = month.ls.find((l) => l.key === key);
      update((d) => makeReal(d, mk, key), { label: `Kept what-if “${line ? line.label : "payment"}” in ${mShort(mk)}` });
      toast.success(`“${line ? line.label : "Payment"}” is now a planned payment in ${mLabel(mk)}.`);
    },
    remove: async (key) => {
      const line = month.ls.find((l) => l.key === key);
      if (line && line.maybe) { // a what-if: nothing real is lost
        update((d) => removeLine(d, mk, key), { label: `Dropped what-if “${line.label}” from ${mShort(mk)}` });
        toast.info(`What-if “${line.label}” dropped.`);
        return;
      }
      if (key.startsWith("tx:") || key.startsWith("ti:")) {
        const ok = await confirm({
          danger: true, title: `Delete this ${line && line.refund ? "money back" : "transfer"} of ${line ? fmt(line.plan) : "money"}?`,
          message: (line && line.outside ? "It's taken out of this account" : "It's removed from both accounts")
            + (line && line.refund ? ", the payment it was for costs what it did before," : "") + " and balances for this month and later months are recalculated.",
          confirmLabel: "Delete transfer",
        });
        if (!ok) return;
        update((d) => removeLine(d, mk, key), { label: `Deleted transfer “${line ? line.label : ""}” in ${mShort(mk)}` });
        toast.info("Transfer deleted.");
        return;
      }
      if (key.startsWith("adj:")) { // a correction to where an account started the month
        const s = startBalances(plan, mk).find((x) => x.key === key.slice(4));
        if (!s) return;
        const from = plan.months[prevM(mk)] ? `what ${mLabel(prevM(mk))} hands across` : s.kind === "bank" ? "its opening balance in Setup" : "nothing";
        const ok = await confirm({
          title: `Remove the ${fmt(Math.abs(s.diff))} correction to ${s.o.name}?`,
          message: `${s.o.name} goes back to starting ${mLabel(mk)} with ${from} (${fmt(s.carried)}), and later months change with it.`,
          confirmLabel: "Remove correction",
        });
        if (!ok) return;
        update((d) => setStartBalances(d, mk, { [s.key]: null }), { label: `Removed the balance correction to “${s.o.name}” in ${mShort(mk)}` });
        toast.info("Correction removed.");
        return;
      }
      if (/^wi?:/.test(key)) { // a planned cash withdrawal: both sides go
        const w = plan.wallets.find((x) => x.id === key.slice(key.indexOf(":") + 1));
        const ok = await confirm({
          title: `Remove the withdrawal into “${w ? w.name : "cash"}” from ${mLabel(mk)}?`,
          message: `It comes out of the bank and the cash pot both, in ${mLabel(mk)} only. Record cash you really took out with Move money → Get cash.`,
          confirmLabel: "Remove from month",
        });
        if (!ok) return;
        update((d) => removeLine(d, mk, key), { label: `Removed the withdrawal into “${w ? w.name : "cash"}” from ${mShort(mk)}` });
        toast.info(`Withdrawal removed from ${mLabel(mk)}.`);
        return;
      }
      const oneOff = key.startsWith("x:"), part = key.startsWith("p:");
      const ok = await confirm({
        danger: true,
        title: part ? `Remove this part payment of ${line ? fmt(line.actual) : "it"}?` : `Remove “${line ? line.label : "this item"}” from ${mLabel(mk)}?`,
        message: part
          ? "It's taken off the bill, which goes back to having that much left to pay."
          : oneOff
            ? "This one-time payment will be deleted, and the balances for this month and later months will be recalculated."
            : `It's hidden in ${mLabel(mk)} only. Other months keep it — change or delete it in Setup to affect every month.`,
        confirmLabel: oneOff || part ? "Delete payment" : "Remove from month",
      });
      if (!ok) return;
      update((d) => removeLine(d, mk, key), { label: `Removed “${line ? line.label : "item"}” from ${mShort(mk)}` });
      toast.info(`“${line ? line.label : "Item"}” removed from ${mLabel(mk)}.`);
    },
  } : null;
  const saveExpense = async ({ type, item, monthKey, line, payment }) => {
    if (type === "maybe") {
      if (!(await confirmNewMonths(monthKey, `This is in ${mLabel(monthKey)}, which isn't started yet.`))) return;
      update((d) => addOneOff(ensureMonthsThrough(d, monthKey), monthKey, { ...item, maybe: true }),
        { label: `Tried what-if “${item.name}” (${fmt(item.amount)}) in ${mShort(monthKey)}` });
      if (monthKey !== mk) setMonth(monthKey);
      setHideMaybes(false);
      toast.success(`What-if “${item.name}” added to ${mLabel(monthKey)}. Check the balances, then keep or drop it.`);
      setAdding(null);
      return;
    }
    if (type === "pay") {
      if (await pay({ monthKey, line, payment })) { setPaying(null); setAdding(null); } // else keep the form open
      return;
    }
    if (type === "once" && !(await confirmNewMonths(monthKey, `This payment is in ${mLabel(monthKey)}, which isn't started yet.`))) return; // keep the form open
    if (type === "once") {
      const verb = item.paid ? "Paid" : "Scheduled";
      update((d) => addOneOff(ensureMonthsThrough(d, monthKey), monthKey, item), { label: `${verb} “${item.name}” (${fmt(item.amount)}) on ${dayMonthLabel(item.date)}` });
      toast.success(`“${item.name}” ${verb.toLowerCase()} on ${dayMonthLabel(item.date)}` + (monthKey === mk ? "." : ` — it's in ${mLabel(monthKey)}.`));
    } else if (type === "monthly") {
      update((d) => addItem(d, "templates", item), { label: `Added monthly item “${item.name}”` });
      toast.success(`“${item.name}” added to every month from ${mLabel(item.startMonth)}.`);
    } else {
      const type = instType(item);
      update((d) => addItem(d, "installments", item), { label: `Added ${type.noun} “${item.name}”` });
      toast.success(`${type.noun[0].toUpperCase() + type.noun.slice(1)} “${item.name}” added from ${mLabel(item.startMonth)}.` + (item.startMonth < firstMonth(plan) ? ` Payments before ${mLabel(firstMonth(plan))} count as already paid.` : ""));
    }
    setAdding(null);
  };
  const saveIncome = async ({ monthKey, line, payment }) => {
    if (!(await confirmNewMonths(monthKey, `This is in ${mLabel(monthKey)}, which isn't started yet.`))) return;
    update((d) => markPaid(ensureMonthsThrough(d, monthKey), monthKey, line.key, payment),
      { label: `${line.label} — received ${fmt(payment.actual)} on ${dayMonthLabel(payment.date)}` });
    toast.success(`“${line.label}” recorded as received` + (monthKey === mk ? "." : ` in ${mLabel(monthKey)}.`));
    setModal(null);
  };
  const saveBalances = async ({ counted, bills }) => {
    if (!(await confirmNewMonths(mk, `${mLabel(mk)} isn't started yet.`))) return;
    const n = Object.keys(counted).length, b = Object.keys(bills).length;
    const what = [n && `${n} account${n === 1 ? "" : "s"}`, b && `${b} card bill${b === 1 ? "" : "s"}`].filter(Boolean).join(" and ");
    update((d) => setCardBills(setStartBalances(ensureMonthsThrough(d, mk), mk, counted), mk, bills),
      { label: what ? `Starting balances of ${mShort(mk)} — ${what} set` : `Starting balances of ${mShort(mk)} checked` });
    toast.success(what ? `Starting balances for ${mLabel(mk)} saved.` : `Starting balances for ${mLabel(mk)} checked.`);
    setBalancing(null);
  };
  const saveCardBill = async (cardId, bill) => {
    if (!(await confirmNewMonths(mk, `${mLabel(mk)} isn't started yet.`))) return;
    const name = ((plan.cards || []).find((c) => c.id === cardId) || {}).name || "Card";
    update((d) => setCardBills(ensureMonthsThrough(d, mk), mk, { [cardId]: bill }),
      { label: bill ? `${name} bill in ${mShort(mk)} set${bill.amount !== undefined ? " to " + fmt(bill.amount) : ""}${bill.note ? " (" + bill.note + ")" : ""}` : `${name} bill in ${mShort(mk)} back to the plan's figure` });
    toast.success(bill ? `${name} bill for ${mLabel(mk)} saved.` : `${name} bill for ${mLabel(mk)} follows the plan again.`);
    setBilling(null);
  };
  const editColl = modal && modal.startsWith("edit:") ? modal.slice(5) : null;

  const payLine = paying && (paying.month === mk ? month.ls : lines(plan, paying.month)).find((l) => l.key === paying.key);
  const closeViewing = useCallback(() => setViewing(null), []);
  const nextLabel = mShort(nextM(mk));
  const overPlan = month.paidOut + month.toPay > month.planned + 0.5; // all this month's spending, paid or not, against the plan

  const accounts = useMemo(() => monthAccounts(plan, month, mk), [plan, month, mk]);
  const allAccounts = [...accounts.banks, ...accounts.wallets, ...accounts.cards];

  /* Money moving between accounts (or in from outside), and card payments. */
  const saveTransfer = async ({ kind, monthKey, from, to, amount, date, note, forMonth, line }) => {
    if (!(await confirmNewMonths(monthKey, `This is in ${mLabel(monthKey)}, which isn't started yet.`))) return;
    const on = date ? " on " + dayMonthLabel(date) : "";
    const name = (ref) => (ref ? viaLabel(plan, ref).replace(/^(Bank|Cash|Card) · /, "") : "outside");
    if (kind === "card") {
      let result;
      update((d) => { result = payCard(ensureMonthsThrough(d, monthKey), monthKey, { cardId: to.id, bankId: from.id, amount, date }); return result.plan; },
        { label: `Paid card “${name(to)}” ${fmt(amount)} from ${name(from)}${on}` });
      const r = result || { toBill: 0, ahead: amount };
      toast.success(r.toBill > 0.005 && r.ahead > 0.005 ? `${fmt(r.toBill)} paid on the bill, ${fmt(r.ahead)} paid ahead.`
        : r.toBill > 0.005 ? `${fmt(r.toBill)} paid on the “${name(to)}” bill.` : `${fmt(r.ahead)} paid ahead on “${name(to)}” — next month's bill goes down.`);
    } else if (kind === "back") {
      update((d) => addMoneyBack(ensureMonthsThrough(d, monthKey), monthKey, { to, amount, date, note, forMonth, line }),
        { label: `Money back ${fmt(amount)} for “${line.label}” (${mShort(forMonth)}) into ${name(to)}${note ? " (" + note + ")" : ""}${on}` });
      toast.success(`${fmt(amount)} back for “${line.label}” — it's in ${name(to)}` + (monthKey === mk ? "." : ` (in ${mLabel(monthKey)}).`));
    } else {
      const verb = { cash: "Withdrew cash", deposit: "Deposited", bank: "Transferred", in: "Received" }[kind] || "Transferred";
      const route = from ? `${name(from)} → ${name(to)}` : `into ${name(to)}`;
      update((d) => addTransfer(ensureMonthsThrough(d, monthKey), monthKey, { from, to, amount, date, note }),
        { label: `${verb} ${fmt(amount)} — ${route}${note ? " (" + note + ")" : ""}${on}` });
      toast.success(`${verb} ${fmt(amount)}: ${route}` + (monthKey === mk ? "." : ` (in ${mLabel(monthKey)}).`));
    }
    setAdding(null);
  };

  /* What-ifs in this month, and what they do to the bank balances. */
  const maybes = month.ls.filter((l) => l.maybe);
  const allMaybes = hideMaybes ? computeMonth(plan, mk).ls.filter((l) => l.maybe) : maybes;
  const withMaybes = hideMaybes ? computeMonth(plan, mk) : month;
  const without = computeMonth(withoutMaybes(plan), mk);
  const shortBecause = withMaybes.short.filter((b) => !without.short.some((x) => x.o.id === b.o.id));
  const maybeTotal = allMaybes.reduce((s, l) => s + N(l.plan), 0);
  const openRows = [
    ...allAccounts.flatMap((a) => a.rows.filter(isOpen).map((line) => ({ line, account: a }))),
    ...month.ls.filter((l) => l.choose && isOpen(l)).map((line) => ({ line, account: ANY_ACCOUNT })), // paid however you choose
  ];
  const { bills: dueBills, billsLeft, rows: todo, count: todoCount } = todoOf(accounts, openRows); // To do: card bills, then lines to tick
  const autoOpen = todo.filter((r) => r.line.auto).length;
  const tickRows = hideAuto ? todo.filter((r) => !r.line.auto) : todo;
  const current = selected === "open" ? null : allAccounts.find((a) => a.key === selected) || allAccounts[0] || null;

  return (
    <>
      <MonthNav value={mk}
        items={pills} openedMonths={plan.months} onSelect={setMonth} onRecord={() => setAdding("record")} onNewExpense={() => setAdding("new")}
        onTransfer={() => setAdding("transfer")} onAction={onAction} canEdit={canEdit} />

      {!opened && (
        <div style={{ marginBottom: 16 }}>
          <Banner tone="info" action={canEdit && <Button size="sm" variant="primary" onClick={startMonth}>Start {mShort(mk)}</Button>}>
            {mLabel(mk)} isn't part of the plan yet — this is a preview.{canEdit ? " Start it to tick things off and change amounts." : ""}
          </Banner>
        </div>
      )}

      <div className="stats">
        <SplitStat highlight label={`In ${plan.banks.length} bank${plan.banks.length === 1 ? "" : "s"}`}
          done={fmt(month.inBankNow)} doneLabel="now — what's ticked off"
          left={fmt(month.inBank)} leftLabel="at month end"
          sub={`Cash ${fmt(month.inCashNow)} now · ${fmt(month.inCash)} at month end`
            + (month.short.length ? ` · ${month.short.length} short by month end` : "")} />
        <SplitStat tone="jade" label="Money in"
          done={fmt(month.received)} doneLabel="received"
          left={fmt(month.toReceive)} leftLabel="still to come"
          ratio={month.received + month.toReceive > 0.005 ? month.received / (month.received + month.toReceive) : undefined}
          barLabel={`${fmt(month.received)} received of ${fmt(month.received + month.toReceive)} expected`}
          sub={month.incomeLines ? (month.incomeDone === month.incomeLines ? "All received" : `${month.incomeDone} of ${month.incomeLines} received`) + ` · ${fmt(month.received + month.toReceive)} expected` : "Nothing expected"} />
        <SplitStat tone="brass" label="Spending"
          done={fmt(month.paidOut)} doneLabel="paid"
          left={fmt(month.toPay)} leftLabel="still to pay"
          ratio={month.paidOut + month.toPay > 0.005 ? month.paidOut / (month.paidOut + month.toPay) : undefined}
          barLabel={`${fmt(month.paidOut)} paid of ${fmt(month.paidOut + month.toPay)}`}
          subTone={overPlan ? "neg" : undefined}
          sub={`${fmt(month.paidOut + month.toPay)} in all`
            + (Math.abs(month.paidOut + month.toPay - month.planned) < 1 ? " · on plan" : ` · ${fmt(Math.abs(month.paidOut + month.toPay - month.planned))} ${overPlan ? "over" : "under"} plan`)
            + (month.paidBack > 0.005 ? ` · ${fmt(month.paidBack)} came back` : "")
            + (month.toChoose > 0.005 ? ` · ${fmt(month.toChoose)} of it from any account` : "")} />
        <StatCard label="Still to do" value={`${todoCount} line${todoCount === 1 ? "" : "s"}`}
          sub={`${todo.length} to tick across ${new Set(todo.map((r) => r.account.key)).size} accounts`
            + (dueBills.length ? ` · ${dueBills.length} card bill${dueBills.length === 1 ? "" : "s"}, ${fmt(billsLeft)} to pay` : "")
            + ` · ${fmt(month.billsNext)} card bills in ${nextLabel}`} />
      </div>

      {canEdit && mk === currentMonthKey() && needsStartCheck(plan, mk) && (
        <div style={{ marginBottom: 16 }}>
          <Banner tone="info" action={<span className="banner-a">
            <Button size="sm" variant="primary" onClick={() => setBalancing({})}>Check balances</Button>
            <Button size="sm" variant="ghost" onClick={() => update((d) => markStartChecked(d, mk), { label: `Starting balances of ${mShort(mk)} checked` })}>They match</Button>
          </span>}>
            New month: check what your banks and cash really had when {mLabel(mk)} started, and what your card statements say to pay. Interest, charges or anything not recorded can change them.
          </Banner>
        </div>
      )}

      {month.short.length > 0 && (
        <div style={{ marginBottom: 16 }}>
          <Banner tone="warn">
            {month.short.map((b) => b.o.name).join(", ")} {month.short.length === 1 ? "goes" : "go"} below zero this month. Move a payment to another bank, or top up.
          </Banner>
        </div>
      )}

      {allMaybes.length > 0 && (
        <div className="whatif" role="status">
          <div className="whatif-t">
            <b>{allMaybes.length} what-if{allMaybes.length === 1 ? "" : "s"} in {mLabel(mk)} · {fmt(maybeTotal)}</b>
            <span>
              {shortBecause.length
                ? `With ${allMaybes.length === 1 ? "it" : "them"}, ${shortBecause.map((b) => b.o.name).join(", ")} would go below zero.`
                : `${allMaybes.length === 1 ? "It fits" : "They fit"} — no bank goes below zero.`}
              {" "}Left in the banks: {fmt(withMaybes.inBank)} with, {fmt(without.inBank)} without.
            </span>
          </div>
          <div className="whatif-a">
            <div className="mseg" role="group" aria-label="Balances">
              <button type="button" aria-pressed={!hideMaybes} className={hideMaybes ? undefined : "on"} onClick={() => setHideMaybes(false)}>With</button>
              <button type="button" aria-pressed={hideMaybes} className={hideMaybes ? "on" : undefined} onClick={() => setHideMaybes(true)}>Without</button>
            </div>
            {actions && !hideMaybes && <Button size="sm" onClick={() => {
              update((d) => allMaybes.reduce((acc, l) => makeReal(acc, mk, l.key), d), { label: `Kept ${allMaybes.length} what-if${allMaybes.length === 1 ? "" : "s"} in ${mShort(mk)}` });
              toast.success("Kept — they're planned payments now.");
            }}>Keep all</Button>}
            {actions && <Button size="sm" variant="ghost" onClick={() => {
              update((d) => allMaybes.reduce((acc, l) => removeLine(acc, mk, l.key), d), { label: `Dropped ${allMaybes.length} what-if${allMaybes.length === 1 ? "" : "s"} in ${mShort(mk)}` });
              setHideMaybes(false);
              toast.info("What-ifs dropped.");
            }}>Drop all</Button>}
          </div>
        </div>
      )}

      <div className="mwork">
        <AccountList plan={plan} accounts={accounts} selected={current ? current.key : "open"} onSelect={pickAccount} openCount={todoCount} />
        <AccountDetail panelRef={panelRef} account={current} openRows={tickRows} bills={dueBills} autoOpen={autoOpen} hideAuto={hideAuto} onHideAuto={setHideAuto} onPayCard={canEdit ? (id) => setAdding({ payCard: id }) : undefined}
          onStartBalance={canEdit ? (key) => setBalancing({ focus: key }) : undefined} onSetBill={canEdit ? setBilling : undefined} actions={actions} onPayments={(l) => setViewing(l.partOf || { month: mk, key: l.key })} openOnly={openOnly} onOpenOnly={setOpenOnly}
          nextLabel={nextLabel} />
      </div>

      {rolling && (
        <RollDialog plan={plan} monthKey={mk} onClose={() => setRolling(false)}
          onConfirm={(counted) => {
            update((d) => {
              const rolled = rollInto(d, mk, {});
              return Object.keys(counted).length ? setStartBalances(rolled, nextM(mk), counted) : rolled;
            }, { label: `Moved into ${mLabel(nextM(mk))}` });
            setMonth(nextM(mk));
            setRolling(false);
            toast.success(`Moved into ${mLabel(nextM(mk))}. Balances carried over.`);
          }} />
      )}

      {payLine && isPayable(payLine) && (
        <RecordPaymentModal plan={plan} monthKey={paying.month} fixedLine={payLine} onSave={saveExpense} onRemovePart={(l, p) => removePart({ ...l, month: paying.month }, p)} onClose={() => setPaying(null)} />
      )}
      {payLine && !isPayable(payLine) && (
        <PayDialog plan={plan} line={payLine} monthKey={mk} onClose={() => setPaying(null)}
          onSave={(p) => {
            const verb = payLine.flow === "in" ? "received" : "paid";
            update((d) => markPaid(d, mk, payLine.key, p), { label: `${payLine.label} — ${verb} ${fmt(p.actual)} in ${mShort(mk)}` });
            setPaying(null);
            toast.success(`“${payLine.label}” marked ${verb} for ${mLabel(mk)}.`);
          }} />
      )}

      {viewing && (
        <PaymentsDialog plan={plan} monthKey={viewing.month} lineKey={viewing.key} onClose={closeViewing}
          onAdd={actions ? (key) => { setViewing(null); setPaying({ month: viewing.month, key }); } : undefined} />
      )}
      {adding === "record" && <RecordPaymentModal plan={plan} monthKey={mk} onSave={saveExpense} onRemovePart={removePart} onClose={() => setAdding(null)} />}
      {(adding === "new" || adding === "maybe") && <NewExpenseModal plan={plan} monthKey={mk} initialType={adding === "maybe" ? "maybe" : "monthly"} onSave={saveExpense} onClose={() => setAdding(null)} />}
      {(adding === "transfer" || adding === "back") && <TransferModal plan={plan} monthKey={mk} initialKind={adding === "back" ? "back" : "cash"} onSave={saveTransfer} onClose={() => setAdding(null)} />}
      {adding && adding.payCard && <TransferModal plan={plan} monthKey={mk} initialKind="card" initialTo={"card|" + adding.payCard} onSave={saveTransfer} onClose={() => setAdding(null)} />}
      {billing && <CardBillDialog plan={plan} monthKey={mk} cardId={billing} onSave={saveCardBill} onClose={() => setBilling(null)} />}
      {balancing && <StartBalancesDialog plan={plan} monthKey={mk} focus={balancing.focus} onSave={saveBalances} onClose={() => setBalancing(null)} />}
      {modal === "income" && <IncomeReceivedModal plan={plan} monthKey={mk} onSave={saveIncome} onClose={() => setModal(null)} />}
      {editColl && (
        <PickItemModal {...PICK[editColl]} items={plan[editColl]} onClose={() => setModal(null)}
          onPick={(item) => { setModal(null); editor.openEdit(editColl, item); }} />
      )}
      {editor.dialogs}
    </>
  );
}
