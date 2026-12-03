import React, { useState } from "react";
import { AccountLogo, Badge, Button, EmptyState, ListBar, NoMatch, Pager, Picker, StatCard, Tabs, cx } from "../../components/ui";
import { useProfile } from "../../contexts/ProfileContext";
import { useListView } from "../../hooks/useListView";
import { useViewMonth } from "../../hooks/useViewMonth";
import { byNumberDesc, byText } from "../../lib/listView";
import { INSTALLMENT_TYPES, N, fmt, instFor, instPaid, instType, mDiff, mLabel, mShort, nextM, ordinal, viaLabel } from "../../domain";
import { viaLogo } from "../../lib/banks";
import { useItemEditor } from "../editors/useItemEditor";

const addMonths = (k, n) => { let m = k; for (let i = 0; i < n; i++) m = nextM(m); return m; };

/** Months still to pay after `mk` (0 = this is the last one). */
function monthsLeft(item, mk) {
  const slice = instFor(item, mk);
  if (!slice) return 0;
  if (slice.of) return slice.of - slice.n;
  const rest = N(item.total) - instPaid(item, mk);
  return rest > 0.005 && N(item.monthly) > 0 ? Math.ceil(rest / N(item.monthly)) : 0;
}

function viaName(plan, via) {
  const list = via?.kind === "card" ? plan.cards : via?.kind === "cash" ? plan.wallets : plan.banks;
  return (list.find((x) => x.id === via?.id) || {}).name || "";
}

function Row({ plan, item, mk, editor, running }) {
  const paid = running ? instPaid(item, mk) : mDiff(item.startMonth, mk) >= 0 ? N(item.total) : 0;
  const total = N(item.total) || 1;
  const pct = Math.min(100, (paid / total) * 100);
  const slice = instFor(item, mk);
  const left = running ? monthsLeft(item, mk) : 0;
  const started = mDiff(item.startMonth, mk) >= 0;
  return (
    <div className="inst">
      <AccountLogo {...viaLogo(plan, item.via)} name={viaName(plan, item.via) || item.name} size="lg" />
      <div className="inst-main">
        <div className="inst-t">
          <b>{item.name}</b>
          {item.type && <Badge>{instType(item).label}</Badge>}
          {running
            ? <Badge tone="brass">{slice.of ? slice.n + " of " + slice.of : "month " + slice.n}</Badge>
            : <Badge tone={started ? "jade" : "grey"}>{started ? "paid off" : "starts " + mShort(item.startMonth)}</Badge>}
          {item.auto && <Badge>auto-debit</Badge>}
        </div>
        <div className="inst-via">{viaLabel(plan, item.via)}{item.day ? " · due " + ordinal(item.day) : ""} · from {mShort(item.startMonth)}</div>
        <div className="bar" role="progressbar" aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100} aria-label={item.name + " paid"}>
          <i className={cx(pct >= 99.5 && "done", !started && "idle")} style={{ width: pct + "%" }} />
        </div>
        <div className="inst-m">
          <span><b className="n">{fmt(paid)}</b> of <span className="n">{fmt(item.total)}</span> paid</span>
          <span>{running ? `${fmt(N(item.total) - paid)} to go · ${left ? "ends " + mLabel(addMonths(mk, left)) : "last payment this month"}` : started ? "Finished" : "Not started"}</span>
        </div>
      </div>
      <div className="inst-r">
        <b className="n">{running ? fmt(slice.amount) : "—"}</b>
        <small>{running ? "this month" : started ? "nothing due" : "from " + mShort(item.startMonth)}</small>
        {editor.canEdit && <Button size="sm" variant="ghost" onClick={() => editor.openEdit("installments", item)} aria-label={"Edit " + item.name}>Edit</Button>}
      </div>
    </div>
  );
}

const ALL = "all";
const owedAfter = (it, mk) => Math.max(0, N(it.total) - instPaid(it, mk));
/** Each tab's sorts; the first is how it's listed to start with. */
const sortsFor = (tab, mk) => (tab === "running"
  ? [
    { value: "end", label: "Finishes first", compare: (a, b) => monthsLeft(a, mk) - monthsLeft(b, mk) },
    { value: "name", label: "Name, A–Z", compare: byText((it) => it.name) },
    { value: "monthly", label: "This month, high to low", compare: byNumberDesc((it) => instFor(it, mk).amount) },
    { value: "owed", label: "Still owed, most first", compare: byNumberDesc((it) => owedAfter(it, mk)) },
  ]
  : [
    { value: "start", label: "Starts, newest first", compare: (a, b) => String(b.startMonth).localeCompare(String(a.startMonth)) },
    { value: "name", label: "Name, A–Z", compare: byText((it) => it.name) },
    { value: "total", label: "Total, high to low", compare: byNumberDesc((it) => it.total) },
  ]);

export default function CommitmentsPage() {
  const { data: plan } = useProfile();
  const [mk] = useViewMonth();
  const editor = useItemEditor({ startMonth: mk });
  const [tab, setTab] = useState("running");
  const [type, setType] = useState(ALL);
  const [account, setAccount] = useState(ALL);

  // only offer the type filter once there's more than one kind
  const types = INSTALLMENT_TYPES.filter((t) => plan.installments.some((it) => instType(it).value === t.value));
  const accounts = [...new Map(plan.installments.filter((it) => it.via).map((it) => [it.via.kind + "|" + it.via.id, viaLabel(plan, it.via)])).entries()]
    .map(([value, label]) => ({ value, label }));
  const ofType = type === ALL || types.length < 2 ? plan.installments : plan.installments.filter((it) => instType(it).value === type);
  const shown = account === ALL ? ofType : ofType.filter((it) => it.via && it.via.kind + "|" + it.via.id === account);
  const running = shown.filter((it) => instFor(it, mk)).sort((a, b) => monthsLeft(a, mk) - monthsLeft(b, mk));
  const idle = shown.filter((it) => !instFor(it, mk));
  const monthlyTotal = running.reduce((s, it) => s + instFor(it, mk).amount, 0);
  const owed = running.reduce((s, it) => s + owedAfter(it, mk), 0) + monthlyTotal;
  const next = running[0];
  const list = useListView(tab === "running" ? running : idle, {
    text: (it) => [it.name, instType(it).label, viaLabel(plan, it.via)].join(" "), sorts: sortsFor(tab, mk), pageSize: 8, reset: [tab, type, account, mk].join("|"),
  });
  const clear = () => { list.setQuery(""); setType(ALL); setAccount(ALL); };

  return (
    <>
      <div className="page-head2">
        <div>
          <h2>Installments &amp; loans</h2>
          <p>Installments, loans and leasing, and how far along each one is. Viewing {mLabel(mk)}.</p>
        </div>
        {editor.canEdit && <Button variant="primary" onClick={() => editor.openAdd("installments")}>+ Add</Button>}
      </div>

      <div className="stats">
        <StatCard highlight label="Due this month" value={fmt(monthlyTotal)} sub={`${running.length} running`} />
        <StatCard label="Still owed" value={fmt(owed)} sub="across everything running, this month included" />
        <StatCard label="Next to finish" value={next ? next.name : "—"} subTone="pos"
          sub={next ? (monthsLeft(next, mk) ? `Last payment in ${mLabel(addMonths(mk, monthsLeft(next, mk)))}` : "Last payment this month") + ` · frees ${fmt(instFor(next, mk).amount)} / month` : "Nothing running"} />
      </div>

      <ListBar view={{ ...list, count: plan.installments.length }} search="Search installments and loans"
        tabs={<Tabs label="Show" value={tab} onChange={setTab}
          tabs={[{ value: "running", label: "Running", count: running.length }, { value: "idle", label: "Upcoming & paid off", count: idle.length }]} />}>
        {types.length > 1 && <Picker label="Type" value={type} onChange={setType} options={[{ value: ALL, label: "All" }, ...types.map((t) => ({ value: t.value, label: t.plural }))]} />}
        {accounts.length > 1 && <Picker label="Paid with" value={account} onChange={setAccount} options={[{ value: ALL, label: "Any account" }, ...accounts]} />}
      </ListBar>

      <section className="insts" aria-label={tab === "running" ? "Running" : "Upcoming and paid off"}>
        {list.count === 0 && !list.query && (type !== ALL || account !== ALL
          ? <NoMatch onClear={clear}>Nothing like that {tab === "running" ? `running in ${mLabel(mk)}` : "upcoming or paid off"}.</NoMatch>
          : <EmptyState>{tab === "running" ? `Nothing running in ${mLabel(mk)}.` : "Nothing upcoming or paid off."}</EmptyState>)}
        {list.count > 0 && list.total === 0 && <NoMatch query={list.query} onClear={clear} />}
        {list.rows.map((it) => <Row key={it.id} plan={plan} item={it} mk={mk} editor={editor} running={tab === "running"} />)}
      </section>
      <Pager view={list} noun={tab === "running" ? "running" : "upcoming and paid off"} label="Installment pages" />
      {editor.dialogs}
    </>
  );
}
