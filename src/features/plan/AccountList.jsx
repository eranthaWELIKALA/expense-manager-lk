import React, { useState } from "react";
import { AccountLogo, Picker, cx } from "../../components/ui";
import { dayMonthLabel, fmt, groupAccounts, groupingsFor, statementName } from "../../domain";

/* How the list is grouped (see groupAccounts): a choice kept on this device, like the theme. */
const GROUP_KEY = "mmp-accounts-by";
const readGrouping = () => { try { return localStorage.getItem(GROUP_KEY) || "type"; } catch { return "type"; } };

/** The tabs over the list: every account, or one kind. Starts on All each visit. */
const KINDS = [
  { value: "all", label: "All" },
  { value: "bank", label: "Banks", noun: "bank" },
  { value: "card", label: "Cards", noun: "card" },
  { value: "cash", label: "Cash", noun: "cash pot" },
];

const sum = (xs, f) => xs.reduce((s, x) => s + f(x), 0);
/** A type group's total: what's in the banks or the cash at month end, or what's owed on the cards. */
const TYPE_TOTAL = {
  bank: (xs) => fmt(sum(xs, (x) => x.closing)),
  cash: (xs) => fmt(sum(xs, (x) => x.closing)),
  card: (xs) => fmt(sum(xs, (x) => x.balance)) + " owed",
};

const status = (a) => {
  if (a.short) return { text: "goes short", dot: "short" };
  if (a.kind === "card") {
    if (a.late) return { text: "bill overdue", dot: "short" };
    if (a.bill && a.bill.left > 0.005) return { text: "pay " + fmt(a.bill.left) + (a.bill.date ? " by " + dayMonthLabel(a.bill.date) : ""), dot: "open" };
    const next = a.next && a.next.statement ? statementName(a.next.cycle) + " on " + dayMonthLabel(a.next.statement) : "bills next month";
    return { text: a.open ? a.open + " open" : a.due > 0.005 ? next : "no charges", dot: a.open ? "open" : "ok" };
  }
  return { text: a.open ? a.open + " open" : "all settled", dot: a.open ? "open" : "ok" };
};

function AccountButton({ a, on, onSelect }) {
  const s = status(a);
  return (
    <button type="button" className={cx("acc", on && "on")} aria-current={on || undefined} onClick={() => onSelect(a.key)}>
      <AccountLogo {...a.logo} name={a.name} />
      <span className="acc-main"><b>{a.name}</b><small><span className={"sdot " + s.dot} aria-hidden />{s.text}</small></span>
      <span className={cx("acc-bal n", (a.short || a.overLimit) && "neg")}>{fmt(a.balance)}</span>
    </button>
  );
}

const TodoIcon = ({ size = 16 }) => (
  <span className="alogo" aria-hidden><span className="alogo-tile todo">
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2"><rect x="4" y="4" width="16" height="16" rx="4" /><path d="M8.5 12.5l2.5 2.5 4.5-5" /></svg>
  </span></span>
);

/**
 * Left column of the month view: every account, plus To do (lines to tick and card bills to pay). Tabs show all accounts or one
 * kind (banks, cards, cash). Accounts are grouped by type (banks, cash, cards, each with its total), by
 * the bank behind them, or by holder; always in the plan's own order. selected: an account key or "open".
 * On wide screens the list stays in view and scrolls inside itself; on narrow ones it folds into a
 * picker that shows the chosen account (see .accs and .accs-pick in plan.css).
 */
export function AccountList({ plan, accounts, selected, onSelect, openCount }) {
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false); // narrow screens only
  const [by, setBy] = useState(readGrouping);
  const [kind, setKind] = useState("all");
  const groupBy = (v) => { try { localStorage.setItem(GROUP_KEY, v); } catch { /* private mode: this visit only */ } setBy(v); };
  const pick = (key) => { setOpen(false); onSelect(key); };
  const list = [...accounts.banks, ...accounts.wallets, ...accounts.cards];
  const chosen = list.find((a) => a.key === selected);
  const kinds = KINDS.filter((k) => k.value === "all" || list.some((a) => a.kind === k.value));
  const shown = KINDS.find((k) => k.value === kind && kinds.includes(k)) || KINDS[0]; // All once that kind's gone
  const ofKind = shown.noun ? list.filter((a) => a.kind === shown.value) : list;
  const match = (a) => !q.trim() || a.name.toLowerCase().includes(q.trim().toLowerCase());
  const groupings = groupingsFor(plan);
  const grouping = groupings.some((g) => g.value === by) ? by : "type";
  const groups = groupAccounts(plan, ofKind, grouping).map((g) => ({ ...g, total: grouping === "type" ? TYPE_TOTAL[g.key](g.items) : "" }));
  const all = list.length;

  return (
    <nav className={cx("accs", open && "open")} aria-label="Accounts">
      <button type="button" className="accs-pick" aria-expanded={open} aria-controls="accs-body" onClick={() => setOpen((o) => !o)}>
        {chosen ? <AccountLogo {...chosen.logo} name={chosen.name} /> : <TodoIcon />}
        <span className="acc-main"><small>Showing</small><b>{chosen ? chosen.name : "To do"}</b></span>
        <span className="accs-pick-r">{all} account{all === 1 ? "" : "s"} <span className="caret" aria-hidden>▾</span></span>
      </button>
      <div className="accs-body" id="accs-body">
      {all > 2 && (
        <div className="accs-tools">
          {kinds.length > 2 && (
            <div className="mseg accs-kind" role="group" aria-label="Show">
              {kinds.map((k) => (
                <button key={k.value} type="button" aria-pressed={shown === k} className={cx(shown === k && "on")} onClick={() => setKind(k.value)}>{k.label}</button>
              ))}
            </div>
          )}
          {all > 5 && (
            <label className="accs-find">
              <span className="sr-only">Find an account</span>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" /></svg>
              <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find an account" />
            </label>
          )}
          <Picker className="accs-by" label="Group by" value={grouping} onChange={groupBy} options={groupings} />
        </div>
      )}
      <button type="button" className={cx("acc", selected === "open" && "on")} aria-current={selected === "open" || undefined} onClick={() => pick("open")}>
        <TodoIcon />
        <span className="acc-main"><b>To do</b><small>Lines to tick, card bills to pay</small></span>
        <span className="acc-bal n">{openCount}</span>
      </button>
      {groups.map((g) => {
        const items = g.items.filter(match);
        if (!items.length) return null;
        return (
          <div key={g.key} className="accs-grp">
            <div className="accs-h"><span>{g.label} · {g.items.length}</span>{g.total && <span className="n">{g.total}</span>}</div>
            {items.map((a) => <AccountButton key={a.key} a={a} on={selected === a.key} onSelect={pick} />)}
          </div>
        );
      })}
      {q.trim() && groups.every((g) => !g.items.some(match)) && <p className="accs-none">No {shown.noun || "account"} matches “{q.trim()}”.</p>}
      </div>
    </nav>
  );
}
