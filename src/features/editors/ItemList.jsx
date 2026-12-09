import React, { useEffect, useRef, useState } from "react";
import { AccountLogos, Button, EmptyState, ListBar, NoMatch, Pager, Picker, Tabs, cx } from "../../components/ui";
import { INSTALLMENT_TYPES, N, groupAccounts, holderNames, instType, viaLabel } from "../../domain";
import { useListView } from "../../hooks/useListView";
import { byNumberAsc, byNumberDesc, byText } from "../../lib/listView";
import { accountLogo, viaLogo } from "../../lib/banks";
import { describe } from "./itemModals";
import { COLLECTIONS } from "./useItemEditor";

const SELF = { banks: "bank", cards: "card", wallets: "cash" };

const viaName = (plan, via) => {
  const list = via?.kind === "card" ? plan.cards : via?.kind === "cash" ? plan.wallets : plan.banks;
  return (list.find((x) => x.id === via?.id) || {}).name;
};
const LINE_PREFIX = { templates: "t:", installments: "i:" };

/** Other methods an item has really been paid with (parts, or paid another way in a month). */
function paidWith(plan, coll, item) {
  const key = LINE_PREFIX[coll] && LINE_PREFIX[coll] + item.id;
  if (!key) return [];
  const out = [];
  Object.values(plan.months || {}).forEach((M) => {
    const ov = (M && M.ov && M.ov[key]) || {};
    if (ov.via) out.push(ov.via);
    (Array.isArray(ov.payments) ? ov.payments : []).forEach((p) => p && p.via && out.push(p.via));
  });
  return out;
}

/**
 * The icons for an item: the account itself, or every account it goes through —
 * each bank a salary is split across, a move's two banks, and any other bank or card it was paid with.
 */
function itemLogos(plan, coll, item) {
  if (SELF[coll]) return [{ ...accountLogo(plan, SELF[coll], item), name: item.name }];
  let vias;
  if (coll === "incomes") vias = (item.splits || []).map((s) => ({ kind: "bank", id: s.bank }));
  else {
    vias = [item.via, ...(item.flow === "move" && item.to ? [{ kind: "bank", id: item.to }] : []), ...paidWith(plan, coll, item)];
  }
  const seen = new Set();
  const logos = vias.filter((v) => v && v.id && !seen.has(v.kind + "|" + v.id) && seen.add(v.kind + "|" + v.id))
    .map((v) => ({ ...viaLogo(plan, v), name: viaName(plan, v) || item.name }));
  return logos.length ? logos : [{ ...viaLogo(plan, null), name: item.name }];
}

/** Monthly items grouped by the account they go through; moves get their own group. */
function groupTemplates(plan, items) {
  const order = [
    ...plan.banks.map((b) => ({ key: "bank|" + b.id, label: "Paid from " + b.name })),
    ...plan.wallets.map((w) => ({ key: "cash|" + w.id, label: "Cash · " + w.name })),
    ...plan.cards.map((c) => ({ key: "card|" + c.id, label: "On " + c.name })),
  ];
  const keyOf = (t) => (t.flow === "move" ? "move" : t.via ? t.via.kind + "|" + t.via.id : (t.flow || "out") === "out" ? "choose" : "");
  const groups = order.map((g) => ({ ...g, items: items.filter((t) => keyOf(t) === g.key) }));
  groups.push({ key: "choose", label: "Paid however you choose", items: items.filter((t) => keyOf(t) === "choose") });
  groups.push({ key: "move", label: "Moves between your banks", items: items.filter((t) => keyOf(t) === "move") });
  const known = new Set(groups.map((g) => g.key));
  groups.push({ key: "other", label: "Payment method missing", items: items.filter((t) => !known.has(keyOf(t))) });
  return groups.filter((g) => g.items.length);
}

/* ---------------- tabs, filters and sorts for each list ---------------- */

const ALL = "all";
/** The order they're kept in: the user's own, set with Reorder. */
const YOURS = { value: "order", label: "Your order" };
const NAME = { value: "name", label: "Name, A–Z", compare: byText((x) => x.name) };
const incomeTotal = (i) => (i.splits || []).reduce((s, x) => s + N(x.amount), 0);

/** Each list's sorts; the first is how it's listed to start with. */
const SORTS = {
  banks: [YOURS, NAME, { value: "opening", label: "Opening balance, high to low", compare: byNumberDesc((b) => b.opening) }],
  incomes: [YOURS, NAME, { value: "amount", label: "Amount, high to low", compare: byNumberDesc(incomeTotal) }],
  wallets: [YOURS, NAME],
  cards: [YOURS, NAME, { value: "limit", label: "Limit, high to low", compare: byNumberDesc((c) => c.limit) }],
  templates: [
    { value: "account", label: "By account" }, NAME,
    { value: "high", label: "Amount, high to low", compare: byNumberDesc((t) => t.amount) },
    { value: "low", label: "Amount, low to high", compare: byNumberAsc((t) => N(t.amount)) },
    { value: "due", label: "Due day", compare: byNumberAsc((t) => t.day || null) },
  ],
  installments: [YOURS, NAME,
    { value: "total", label: "Total, high to low", compare: byNumberDesc((i) => i.total) },
    { value: "start", label: "Starts, newest first", compare: (a, b) => String(b.startMonth || "").localeCompare(String(a.startMonth || "")) },
  ],
};

/** Setup's name for a group of banks, cash pots or cards: whose they are, or the bank behind them. */
const groupLabel = (coll, g) => (g.bank === undefined ? g.label
  : coll === "cards" ? (g.bank ? "Billed to " + g.label : "No usual bank")
  : coll === "wallets" ? (g.bank ? "Taken out of " + g.label : "No bank") : g.label);

/**
 * "By bank" or "By holder" for banks, cash pots or cards: sorted so each group is together (in the
 * plan's order, as groupAccounts lists them), and shown under a heading per group.
 */
function accountSort(plan, coll, items, by, label) {
  const kind = SELF[coll];
  const wrap = (xs) => xs.map((o) => ({ kind, o }));
  const at = new Map(groupAccounts(plan, wrap(items), by).flatMap((g) => g.items).map((a, i) => [a.o.id, i]));
  return {
    value: by, label, compare: (a, b) => at.get(a.id) - at.get(b.id),
    group: (rows) => groupAccounts(plan, wrap(rows), by).map((g) => ({ key: g.key, label: groupLabel(coll, g), items: g.items.map((a) => a.o) })),
  };
}

/** A list's sorts for this plan. A sort with `group(rows)` shows its rows under headings. */
function sortsFor(plan, coll, items) {
  if (coll === "templates") return SORTS.templates.map((s) => (s.value === "account" ? { ...s, group: (rows) => groupTemplates(plan, rows) } : s));
  if (!SELF[coll]) return SORTS[coll];
  const [first, ...rest] = SORTS[coll];
  return [
    first,
    ...(coll !== "banks" && plan.banks.length > 1 ? [accountSort(plan, coll, items, "bank", "By bank")] : []),
    ...(holderNames(plan).length ? [accountSort(plan, coll, items, "holder", "By holder")] : []),
    ...rest,
  ];
}

/** Lists the user can put in their own order (Reorder), and what that order is used for. */
const REORDER = {
  banks: "Banks, cash pots and cards are listed in this order everywhere: the Month page, Setup and every list you pick an account from.",
  wallets: "Banks, cash pots and cards are listed in this order everywhere: the Month page, Setup and every list you pick an account from.",
  cards: "Banks, cash pots and cards are listed in this order everywhere: the Month page, Setup and every list you pick an account from.",
  incomes: "Salaries are listed in this order.",
  installments: "Installments and loans are listed in this order here.",
};

const Grip = () => (
  <svg className="sord-grip" width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
    <circle cx="9" cy="6" r="1.6" /><circle cx="15" cy="6" r="1.6" /><circle cx="9" cy="12" r="1.6" /><circle cx="15" cy="12" r="1.6" /><circle cx="9" cy="18" r="1.6" /><circle cx="15" cy="18" r="1.6" />
  </svg>
);
const Arrow = ({ up }) => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d={up ? "M6 14l6-6 6 6" : "M6 10l6 6 6-6"} />
  </svg>
);

/**
 * Every item of a list in its stored order, to put in the user's own: drag a row (mouse), or move it
 * up or down a place with its arrows (touch, keyboard). Each move is saved at once with
 * `onMove(id, to)` (to: its new position, 0 = first).
 */
function ReorderList({ coll, items, logos, describeItem, onMove }) {
  const [drag, setDrag] = useState(null); // id being dragged
  const [over, setOver] = useState(null); // {id, after}: where it would land
  const [said, setSaid] = useState(""); // what happened, for screen readers
  const [focus, setFocus] = useState(null); // {id, dir}: the arrow to keep focus on after a move
  const buttons = useRef(new Map());

  useEffect(() => { // the moved row's arrow keeps focus; at the end of the list, its other arrow
    if (!focus) return;
    const want = buttons.current.get(focus.id + ":" + focus.dir), other = buttons.current.get(focus.id + ":" + -focus.dir);
    const el = want && !want.disabled ? want : other;
    if (el) el.focus();
  }, [focus]);

  const moveTo = (item, to) => {
    onMove(item.id, to);
    setSaid(`${item.name} moved to ${to + 1} of ${items.length}.`);
  };
  const step = (item, i, dir) => { moveTo(item, i + dir); setFocus({ id: item.id, dir, n: Date.now() }); };
  const stop = () => { setDrag(null); setOver(null); };
  const drop = (e) => {
    e.preventDefault();
    const item = items.find((x) => x.id === drag);
    if (item && over && over.id !== drag) {
      const rest = items.filter((x) => x.id !== drag);
      const to = rest.findIndex((x) => x.id === over.id) + (over.after ? 1 : 0);
      if (to !== items.indexOf(item)) moveTo(item, to);
    }
    stop();
  };

  return (
    <>
      <p className="sord-note">Drag a row, or move it with its arrows. {REORDER[coll]}</p>
      <ol className="sord" aria-label="Order">
        {items.map((item, i) => {
          const name = item.name || "this";
          return (
            <li key={item.id} draggable className={cx("srow sord-row", drag === item.id && "dragging",
              over && over.id === item.id && over.id !== drag && (over.after ? "drop-after" : "drop-before"))}
              onDragStart={(e) => { setDrag(item.id); e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", item.id); }}
              onDragOver={(e) => {
                if (!drag) return;
                e.preventDefault();
                const r = e.currentTarget.getBoundingClientRect();
                const after = e.clientY > r.top + r.height / 2;
                if (!over || over.id !== item.id || over.after !== after) setOver({ id: item.id, after });
              }}
              onDrop={drop} onDragEnd={stop}>
              <Grip />
              <AccountLogos logos={logos.get(item.id)} />
              <div className="srow-main"><b>{item.name}</b><small>{describeItem(item).sub}</small></div>
              <span className="sord-bs">
                {[-1, 1].map((dir) => (
                  <button key={dir} type="button" className="sord-b" disabled={dir < 0 ? i === 0 : i === items.length - 1}
                    aria-label={`Move ${name} ${dir < 0 ? "up" : "down"}`} title={dir < 0 ? "Move up" : "Move down"}
                    ref={(el) => { const k = item.id + ":" + dir; if (el) buttons.current.set(k, el); else buttons.current.delete(k); }}
                    onClick={() => step(item, i, dir)}><Arrow up={dir < 0} /></button>
                ))}
              </span>
            </li>
          );
        })}
      </ol>
      <p className="sr-only" role="status" aria-live="polite">{said}</p>
    </>
  );
}

/** What kind of monthly item it is — the Every month tabs. */
const TEMPLATE_KINDS = [
  { value: "bills", label: "Bills", test: (t) => (t.flow || "out") === "out" && !t.budget },
  { value: "budgets", label: "Budgets", test: (t) => (t.flow || "out") === "out" && !!t.budget },
  { value: "income", label: "Income", test: (t) => t.flow === "in" },
  { value: "moves", label: "Moves", test: (t) => t.flow === "move" },
];
const KINDS = {
  templates: TEMPLATE_KINDS,
  installments: INSTALLMENT_TYPES.map((t) => ({ value: t.value, label: t.plural, test: (it) => instType(it).value === t.value })),
};

/** The accounts the items are paid with, for the "Paid with" filter ("kind|id"; "choose": however you choose). */
function accountChoices(plan, coll, items) {
  if (coll !== "templates" && coll !== "installments") return [];
  const used = new Set(items.map((x) => (x.via ? x.via.kind + "|" + x.via.id : "choose")));
  const all = [
    ...plan.banks.map((b) => ({ value: "bank|" + b.id, label: b.name })),
    ...plan.wallets.map((w) => ({ value: "cash|" + w.id, label: w.name })),
    ...plan.cards.map((c) => ({ value: "card|" + c.id, label: c.name })),
    { value: "choose", label: "Choose when paying" },
  ];
  return all.filter((a) => used.has(a.value));
}
const paidWithKey = (x) => (x.via ? x.via.kind + "|" + x.via.id : "choose");

/**
 * One collection as a titled section, with Add and an Edit button per row (delete lives in the edit
 * dialog). Monthly items and installments are split into tabs by kind and can be filtered by the
 * account they're paid with; every list can be searched and sorted, a page at a time. Banks, cash pots
 * and cards can also be listed by bank or by holder. Reorder puts a whole list (not a filtered `items`)
 * in the user's own order: the order it's listed in to start with, and everywhere for accounts.
 * `editor` is the object returned by useItemEditor().
 */
export function ItemList({ plan, coll, title, description, editor, items = plan[coll], empty, pageSize = 10 }) {
  const { noun, plural } = COLLECTIONS[coll];
  const [reordering, setReordering] = useState(false);
  const canReorder = editor.canEdit && typeof editor.move === "function" && !!REORDER[coll] && items === plan[coll] && items.length > 1;
  const ordering = reordering && canReorder;
  const kinds = (KINDS[coll] || []).map((k) => ({ ...k, count: items.filter(k.test).length })).filter((k) => k.count);
  const [kind, setKind] = useState(ALL);
  const [account, setAccount] = useState(ALL);
  const tab = kinds.some((k) => k.value === kind) ? kind : ALL;
  const accounts = accountChoices(plan, coll, items);
  const paidWith = accounts.some((a) => a.value === account) ? account : ALL;
  const inTab = tab === ALL ? items : items.filter(kinds.find((k) => k.value === tab).test);
  const filtered = paidWith === ALL ? inTab : inTab.filter((x) => paidWithKey(x) === paidWith);
  const view = useListView(filtered, {
    text: (x) => { const d = describe[coll](plan, x, viaLabel); return [x.name, d.sub, d.amount].join(" "); },
    sorts: sortsFor(plan, coll, items), pageSize, reset: tab + "|" + paidWith,
  });
  const groups = view.sortBy && view.sortBy.group ? view.sortBy.group(view.rows) : [{ key: "all", label: "", items: view.rows }];
  const logos = new Map(items.map((item) => [item.id, itemLogos(plan, coll, item)]));
  const stacked = [...logos.values()].some((l) => l.length > 1); // widen every row's icon column so names line up
  const clear = () => { view.setQuery(""); setKind(ALL); setAccount(ALL); };
  return (
    <section className={"slist" + (stacked ? " stacked" : "")} aria-labelledby={"sl-" + coll}>
      <div className="slist-h">
        <div>
          <h2 id={"sl-" + coll}>{title} <span className="slist-n" aria-hidden>{items.length}</span></h2>
          {description && <p>{description}</p>}
        </div>
        {editor.canEdit && (
          <span className="slist-act">
            {ordering
              ? <Button key="done" size="sm" variant="primary" onClick={() => setReordering(false)}>Done</Button>
              : <>
                {canReorder && <Button size="sm" variant="ghost" onClick={() => setReordering(true)} title={`Put your ${plural} in your own order`}>Reorder</Button>}
                <Button size="sm" onClick={() => editor.openAdd(coll)}>+ Add {noun}</Button>
              </>}
          </span>
        )}
      </div>
      {items.length === 0 && <EmptyState>{empty || `No ${plural} yet.`}</EmptyState>}
      {ordering && <ReorderList coll={coll} items={items} logos={logos} describeItem={(x) => describe[coll](plan, x, viaLabel)} onMove={(id, to) => editor.move(coll, id, to)} />}
      {!ordering && items.length > 0 && (
        <ListBar view={{ ...view, count: items.length }} search={`Search ${title.toLowerCase()}`}
          tabs={kinds.length > 1 && (
            <Tabs label={title + " by kind"} value={tab} onChange={setKind}
              tabs={[{ value: ALL, label: "All", count: items.length }, ...kinds.map(({ value, label, count }) => ({ value, label, count }))]} />
          )}>
          {accounts.length > 1 && (
            <Picker label="Paid with" value={paidWith} onChange={setAccount} options={[{ value: ALL, label: "Any account" }, ...accounts]} />
          )}
        </ListBar>
      )}
      {!ordering && items.length > 0 && view.total === 0 && <NoMatch query={view.query} onClear={clear}>{view.query ? undefined : `No ${plural} here.`}</NoMatch>}
      {!ordering && groups.map((g) => (
        <div key={g.key} role="group" aria-label={g.label || undefined}>
          {g.label && <div className="slist-g">{g.label}</div>}
          {g.items.map((item) => {
            const d = describe[coll](plan, item, viaLabel);
            return (
              <div className="srow" key={item.id}>
                <AccountLogos logos={logos.get(item.id)} />
                <div className="srow-main">
                  <b>{item.name}</b>
                  <small>{d.sub}</small>
                </div>
                {d.amount ? <span className="n srow-amt">{d.amount}</span> : <span />}
                {editor.canEdit
                  ? <Button size="sm" variant="ghost" onClick={() => editor.openEdit(coll, item)} aria-label={"Edit " + item.name}>Edit</Button>
                  : <span />}
              </div>
            );
          })}
        </div>
      ))}
      {!ordering && <Pager view={view} noun={plural} label={title + " pages"} />}
    </section>
  );
}
