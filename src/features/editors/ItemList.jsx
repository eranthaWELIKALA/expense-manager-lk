import React, { useState } from "react";
import { AccountLogos, Button, EmptyState, ListBar, NoMatch, Pager, Picker, Tabs } from "../../components/ui";
import { INSTALLMENT_TYPES, N, instType, viaLabel } from "../../domain";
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
const PLURAL = { banks: "bank accounts", incomes: "salaries", wallets: "cash pots", cards: "cards", templates: "monthly items", installments: "installments and loans" };
const AS_ADDED = { value: "added", label: "As added" };
const NAME = { value: "name", label: "Name, A–Z", compare: byText((x) => x.name) };
const incomeTotal = (i) => (i.splits || []).reduce((s, x) => s + N(x.amount), 0);

/** Each list's sorts; the first is how it's listed to start with. */
const SORTS = {
  banks: [AS_ADDED, NAME, { value: "opening", label: "Opening balance, high to low", compare: byNumberDesc((b) => b.opening) }],
  incomes: [AS_ADDED, NAME, { value: "amount", label: "Amount, high to low", compare: byNumberDesc(incomeTotal) }],
  wallets: [AS_ADDED, NAME],
  cards: [AS_ADDED, NAME, { value: "limit", label: "Limit, high to low", compare: byNumberDesc((c) => c.limit) }],
  templates: [
    { value: "account", label: "By account" }, NAME,
    { value: "high", label: "Amount, high to low", compare: byNumberDesc((t) => t.amount) },
    { value: "low", label: "Amount, low to high", compare: byNumberAsc((t) => N(t.amount)) },
    { value: "due", label: "Due day", compare: byNumberAsc((t) => t.day || null) },
  ],
  installments: [AS_ADDED, NAME,
    { value: "total", label: "Total, high to low", compare: byNumberDesc((i) => i.total) },
    { value: "start", label: "Starts, newest first", compare: (a, b) => String(b.startMonth || "").localeCompare(String(a.startMonth || "")) },
  ],
};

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
 * account they're paid with; every list can be searched and sorted, a page at a time.
 * `editor` is the object returned by useItemEditor().
 */
export function ItemList({ plan, coll, title, description, editor, items = plan[coll], empty, pageSize = 10 }) {
  const { noun } = COLLECTIONS[coll];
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
    sorts: SORTS[coll], pageSize, reset: tab + "|" + paidWith,
  });
  const grouped = coll === "templates" && view.sort === "account";
  const groups = grouped ? groupTemplates(plan, view.rows) : [{ key: "all", label: "", items: view.rows }];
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
        {editor.canEdit && <Button size="sm" onClick={() => editor.openAdd(coll)}>+ Add {noun}</Button>}
      </div>
      {items.length === 0 && <EmptyState>{empty || `No ${PLURAL[coll]} yet.`}</EmptyState>}
      {items.length > 0 && (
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
      {items.length > 0 && view.total === 0 && <NoMatch query={view.query} onClear={clear}>{view.query ? undefined : `No ${PLURAL[coll]} here.`}</NoMatch>}
      {groups.map((g) => (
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
      <Pager view={view} noun={PLURAL[coll]} label={title + " pages"} />
    </section>
  );
}
