import React, { useEffect, useMemo, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { Button, EmptyState, ListBar, NoMatch, Pager, Picker, StatCard, Tabs } from "../../components/ui";
import { useProfile } from "../../contexts/ProfileContext";
import { useToast } from "../../contexts/ToastContext";
import { useListView } from "../../hooks/useListView";
import { useViewMonth } from "../../hooks/useViewMonth";
import { byNumberAsc, byNumberDesc, byText } from "../../lib/listView";
import { addItem, budgetView, dayMonthLabel, fmt, lines, mLabel, mShort, monthRail, setOverride } from "../../domain";
import { NewExpenseModal, RecordPaymentModal } from "../editors/ExpenseModal";
import { MonthNav } from "../plan/MonthNav";
import { usePayments } from "../plan/usePayments";
import { BillList } from "./BillList";
import { BudgetCard, cardAnchor } from "./BudgetCard";

const plural = (n, one, many = one + "s") => `${n} ${n === 1 ? one : many}`;

/** How much went out of banks, cash and cards across the month's budgets and bills. */
function byKind(view) {
  const t = { bank: 0, cash: 0, card: 0 };
  for (const b of [...view.budgets, ...view.bills]) for (const p of b.payments) t[p.via.kind] = (t[p.via.kind] || 0) + p.amount;
  return t;
}
const ALL = "all";
const AS_PLANNED = { value: "plan", label: "As planned" };
const NAME = { value: "name", label: "Name, A–Z", compare: byText((s) => s.label) };
const AMOUNT = { value: "amount", label: "Amount, high to low", compare: byNumberDesc((s) => s.plan) };

/** The page's tabs: what each lists, how it can be filtered and sorted, and how many to a page. */
const TABS = {
  budgets: {
    label: "Budgets", note: "Spent in several payments", noun: "budgets", pageSize: 6,
    filters: [
      { value: "open", label: "Still open", test: (s) => !s.closed },
      { value: "over", label: "Over budget", test: (s) => s.over },
      { value: "closed", label: "Closed", test: (s) => s.closed },
    ],
    sorts: [AS_PLANNED, NAME, AMOUNT,
      { value: "spent", label: "Spent, most first", compare: byNumberDesc((s) => s.spent) },
      { value: "left", label: "Left, most first", compare: byNumberDesc((s) => (s.closed ? 0 : s.left)) }],
  },
  bills: {
    label: "Bills", note: "Paid at once", noun: "bills", pageSize: 12,
    filters: [
      { value: "unpaid", label: "To pay", test: (s) => !s.closed },
      { value: "late", label: "Late", test: (s) => s.late },
      { value: "part", label: "Part paid", test: (s) => !s.closed && s.spent > 0.005 },
      { value: "paid", label: "Paid", test: (s) => s.closed },
    ],
    sorts: [{ value: "due", label: "Due date", compare: byNumberAsc((s) => (s.due ? Date.parse(s.due) : null)) }, AS_PLANNED, NAME, AMOUNT],
  },
  parts: {
    label: "Paid in parts", note: "Bills and other payments made in more than one go", noun: "payments", pageSize: 6,
    filters: [{ value: "open", label: "Still to pay", test: (s) => !s.closed }, { value: "paid", label: "Paid", test: (s) => s.closed }],
    sorts: [AS_PLANNED, NAME, AMOUNT],
  },
};
const tabOf = (view, anchor) => ["budgets", "bills", "parts"].find((t) => view[t].some((s) => cardAnchor(s.key) === anchor)) || null;

const mostly = (k) => (k.card >= k.bank && k.card >= k.cash ? "card" : k.cash >= k.bank ? "cash" : "bank");

/**
 * /p/:id/budgets — every monthly item of the month on screen. Budgets come with the payments that
 * made them up: when, how much and from which account, against the budget and the months before.
 * Bills (paid at once) are listed after them to tick off, then everything paid in parts.
 * Totals are across the budgets and bills. Opens on a card when the URL has its #anchor.
 */
export default function BudgetsPage() {
  const { data: plan, update, canEdit } = useProfile();
  const [mk, setMonth] = useViewMonth();
  const { pay, removePart } = usePayments(mk);
  const toast = useToast();
  const { hash } = useLocation();
  const [paying, setPaying] = useState(null); // line key
  const [adding, setAdding] = useState(false);
  const view = useMemo(() => budgetView(plan, mk), [plan, mk]);
  const pills = useMemo(() => monthRail(plan, mk), [plan, mk]);
  const focus = hash ? decodeURIComponent(hash.slice(1)) : null;

  // tabs: budgets, bills and lines paid in parts, each searched, filtered and sorted on its own
  const tabs = Object.entries(TABS).map(([value, d]) => ({ value, label: d.label, count: view[value].length })).filter((x) => x.count);
  const [picked, setPicked] = useState(null);
  const tab = (tabs.find((x) => x.value === picked) || tabs[0] || {}).value || "budgets";
  const def = TABS[tab];
  const [status, setStatus] = useState(ALL);
  const filter = def.filters.find((f) => f.value === status);
  const list = useListView(filter ? view[tab].filter(filter.test) : view[tab], {
    text: (s) => [s.label, s.line.tag].join(" "), sorts: def.sorts, pageSize: def.pageSize, reset: tab + "|" + (filter ? filter.value : ALL) + "|" + mk,
  });
  const pickTab = (t) => { setPicked(t); setStatus(ALL); };

  const focusTab = focus ? tabOf(view, focus) : null;
  useEffect(() => { // came from a line on the Month page (or a bill's payments): open its tab and page
    if (!focusTab) return;
    if (tab !== focusTab || filter) { setPicked(focusTab); setStatus(ALL); return; }
    list.show((s) => cardAnchor(s.key) === focus);
  }, [focus, focusTab, tab]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { // …then bring its card into view
    if (!focus) return;
    const el = document.getElementById(focus);
    if (el && el.scrollIntoView) el.scrollIntoView({ block: "start", behavior: "smooth" });
  }, [focus, mk, tab, list.page]);

  const payLine = paying && lines(plan, mk).find((l) => l.key === paying);
  const t = view.totals;
  const kinds = byKind(view);
  const spentAll = kinds.bank + kinds.cash + kinds.card || 1;
  const pct = (v) => (Math.max(0, v) / spentAll) * 100 + "%";
  const timing = t.status === "now"
    ? (t.budgetLeft > 0.005 && t.daysLeft ? `about ${fmt(t.budgetLeft / t.daysLeft)} a day for ${plural(t.daysLeft, "day")}` : plural(t.daysLeft, "day") + " left in the month")
    : t.status === "past" ? "Month ended " + dayMonthLabel(view.range.to) : "Starts " + dayMonthLabel(view.range.from);
  const billsToPay = view.bills.length - t.billsPaid;
  const counts = [view.budgets.length && plural(view.budgets.length, "budget"), view.bills.length && plural(view.bills.length, "bill")].filter(Boolean).join(" · ");
  const edit = canEdit ? { onAdd: (s) => setPaying(s.key), onRemove: (line, p) => removePart(line, p, { ask: true }) } : {};
  const unpay = (s) => {
    update((d) => setOverride(d, mk, s.key, "done", false), { label: `${s.label} — marked unpaid in ${mShort(mk)}`, group: `set:${mk}:${s.key}:done` });
    toast.info(`“${s.label}” marked unpaid.`);
  };
  const empty = !view.budgets.length && !view.bills.length;

  return (
    <>
      <MonthNav value={mk} items={pills} openedMonths={plan.months} onSelect={setMonth} canEdit={false} />

      <div className="page-head2">
        <div>
          <h2>Budgets</h2>
          <p>Every monthly item in {mLabel(mk)}. Budgets show each payment towards them: when, how much and which account it came from. Bills are paid at once, so you tick them off.</p>
        </div>
        {canEdit && <Button variant="primary" onClick={() => setAdding(true)}>+ New budget or bill</Button>}
      </div>

      {!empty && (
        <div className="stats">
          <StatCard highlight label="Planned" value={fmt(t.plan)} sub={counts} />
          <StatCard label="Spent" value={fmt(t.spent)} subTone={t.over ? "neg" : undefined}
            sub={plural(t.payments, "payment") + (t.over ? ` · ${t.over} over budget` : "")} />
          <StatCard label="Left to pay" value={fmt(t.left)} subTone={t.billsLate ? "neg" : undefined}
            sub={[billsToPay && (t.billsLate ? `${plural(billsToPay, "bill")} to pay, ${t.billsLate} late` : `${plural(billsToPay, "bill")} to pay`), timing].filter(Boolean).join(" · ")} />
          <StatCard label="Paid with" value={t.spent > 0.005 ? "Mostly " + mostly(kinds) : "—"}>
            <div className="route" role="img" aria-label={`Bank ${fmt(kinds.bank)}, cash ${fmt(kinds.cash)}, card ${fmt(kinds.card)}`}>
              <i className="d" style={{ width: pct(kinds.bank) }} /><i className="c" style={{ width: pct(kinds.cash) }} /><i className="k" style={{ width: pct(kinds.card) }} />
            </div>
            <div className="route-k" aria-hidden><span className="d">Bank {fmt(kinds.bank)}</span><span className="c">Cash {fmt(kinds.cash)}</span><span className="k">Card {fmt(kinds.card)}</span></div>
          </StatCard>
        </div>
      )}

      {empty && (
        <EmptyState action={canEdit && <Button onClick={() => setAdding(true)}>+ New budget or bill</Button>}>
          Nothing to pay every month in {mLabel(mk)}. A budget is a monthly amount you spend in several payments — groceries, fuel —
          from one account or several. A bill is paid at once — rent, electricity. Monthly items you add in <Link to="../setup">Setup</Link> show here too.
        </EmptyState>
      )}

      {!empty && (
        <>
          <ListBar view={list} search={`Search ${def.noun}`} minSearch={0}
            tabs={<Tabs label="Monthly items" value={tab} onChange={pickTab} tabs={tabs} />}>
            <Picker label="Show" value={filter ? filter.value : ALL} onChange={setStatus}
              options={[{ value: ALL, label: "All" }, ...def.filters.map(({ value, label }) => ({ value, label }))]} />
          </ListBar>
          <p className="buds-note mut">
            {def.note}{tab === "bills" ? ` · ${t.billsPaid} of ${view.bills.length} paid` : ""}
            {list.total !== view[tab].length ? ` · showing ${list.total} of ${view[tab].length}` : ""}
          </p>
          <section className="buds" id={"buds-" + tab} aria-label={def.label}>
            {list.total === 0 && <NoMatch query={list.query} onClear={() => { list.setQuery(""); setStatus(ALL); }}>{list.query ? undefined : `No ${def.noun} like that in ${mLabel(mk)}.`}</NoMatch>}
            {tab === "bills"
              ? list.rows.length > 0 && <BillList plan={plan} bills={list.rows} {...(canEdit ? { onPay: (s) => setPaying(s.key), onUnpay: unpay } : {})} />
              : list.rows.map((s) => <BudgetCard key={s.key} plan={plan} s={s} highlight={focus === cardAnchor(s.key)} {...edit} />)}
          </section>
          <Pager view={list} noun={def.noun} label={def.label + " pages"} />
        </>
      )}

      {payLine && (
        <RecordPaymentModal plan={plan} monthKey={mk} fixedLine={payLine} onClose={() => setPaying(null)}
          onSave={async (r) => { if (r.type === "pay" && (await pay(r))) setPaying(null); }}
          onRemovePart={(line, p) => removePart(line, p)} />
      )}
      {adding && (
        <NewExpenseModal plan={plan} monthKey={mk} monthlyOnly onClose={() => setAdding(false)}
          onSave={({ item }) => {
            update((d) => addItem(d, "templates", item), { label: `Added monthly item “${item.name}”` });
            toast.success(`“${item.name}” added to every month from ${mLabel(item.startMonth)}.`);
            setAdding(false);
          }} />
      )}
    </>
  );
}
