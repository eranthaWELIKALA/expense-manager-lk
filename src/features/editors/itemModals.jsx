import React from "react";
import { Button, Field, FormModal, MoneyInput, RemoveButton, Select } from "../../components/ui";
import { useForm } from "../../hooks/useForm";
import {
  N, PAY_DAYS, addDays, dateInMonth, dayMonthLabel, firstMonth, fmt, holderOf, instType, isMonthKey, mLabel, mShort, nextM, numOr, ordinal, ownHolder, uid, walletBanks,
} from "../../domain";
import { validateAmount, validateDay, validateMonth, validateName } from "../../lib/validation";
import { bankInfo, cardLogoIds, networkInfo } from "../../lib/banks";
import {
  AlsoPaidWithField, BankField, BanksField, CountField, HolderField, InstallmentFields, LogoField, MoneyField, MonthField, NameField, PaidHowField, PaymentMethodField, TextField,
  CHOOSE, decodeAlso, decodeVia, defaultVia, encodeVia, monthChoices, validateVia, viaOrChoose,
} from "./fields";

/* Add / edit dialogs for every plan collection.
   Each takes {plan, item?, onSave(item), onClose, onDelete?}; `item` absent = create. */

const str = (v) => (v === undefined || v === null ? "" : String(v));
const titleFor = (item, noun) => (item ? "Edit " + noun : "Add " + noun);

/* ---------------- bank ---------------- */
/** Keep an explicit logo choice; "" (match the name) isn't stored. */
const withChoice = (obj, key, value) => { const next = { ...obj }; if (value) next[key] = value; else delete next[key]; return next; };

/** Who holds a card or cash pot when its own holder is left empty: the holder of bank `bankId`. */
const bankHolder = (plan, bankId) => ownHolder(plan.banks.find((b) => b.id === bankId));

export function BankModal({ plan, item, onSave, onClose, onDelete }) {
  const form = useForm(
    { name: str(item?.name), holder: ownHolder(item), note: str(item?.note), opening: str(item?.opening ?? 0), logo: str(item?.logo) },
    (v) => ({ name: validateName(v.name), opening: validateAmount(v.opening, { label: "Balance", required: false }) }),
  );
  const save = form.guard((v) => onSave(withChoice(withChoice({ ...(item || { id: uid("bk") }), name: v.name.trim(), note: v.note.trim(), opening: numOr(v.opening) }, "logo", v.logo),
    "holder", v.holder.trim())));
  return (
    <FormModal title={titleFor(item, "bank account")} description="Every rupee lives in a bank or a cash pot." submitLabel={item ? "Save" : "Add bank"}
      onSubmit={save} onClose={onClose} onDelete={onDelete}>
      <NameField form={form} placeholder="e.g. Commercial Bank" />
      <LogoField form={form} name="logo" label="Bank" />
      <HolderField plan={plan} form={form} hint="Optional: whose account it is. The Month page can group accounts by holder." />
      <TextField form={form} name="note" label="Note" placeholder="optional" />
      <MoneyField form={form} name="opening" label="Balance at start" hint="Only used for your very first month; later months carry over automatically." />
    </FormModal>
  );
}

/* ---------------- cash pot ---------------- */
/**
 * A cash pot and the banks its cash is taken out of. Cash comes in with Move money → Get cash as you
 * take it out. An older pot with a withdrawal planned every month can stop it from `startMonth`.
 * onSave(item, {stop})
 */
export function WalletModal({ plan, item, startMonth, onSave, onClose, onDelete }) {
  const planned = !!item && N(item.amount) > 0;
  const form = useForm(
    { name: str(item?.name), holder: ownHolder(item), banks: item ? walletBanks(plan, item) : plan.banks[0] ? [plan.banks[0].id] : [], stop: true },
    (v) => ({ name: validateName(v.name), banks: v.banks.length ? "" : "Pick at least one bank." }),
  );
  const v = form.values;
  const save = form.guard((vals) => onSave(withChoice({ ...(item || { id: uid("w"), amount: 0 }), name: vals.name.trim(), banks: vals.banks, from: vals.banks[0] }, "holder", vals.holder.trim()),
    { stop: planned && vals.stop }));
  const inherited = bankHolder(plan, v.banks[0]);
  const bankName = (id) => (plan.banks.find((b) => b.id === id) || {}).name || "the bank";
  const month = isMonthKey(startMonth) ? mLabel(startMonth) : "this month";
  return (
    <FormModal title={titleFor(item, "cash pot")} description="Money you take out of the bank and spend by hand. Record cash as you take it out with Move money → Get cash. Leftover cash carries into next month."
      submitLabel={item ? "Save" : "Add cash pot"} onSubmit={save} onClose={onClose} onDelete={onDelete}>
      <NameField form={form} placeholder="e.g. Daily cash" />
      <BanksField plan={plan} form={form} name="banks" label="Taken out of"
        hint={v.banks.length > 1 ? `Get cash offers these banks first, starting with ${bankName(v.banks[0])}.` : "Pick every bank you take cash out of. Get cash offers them first."} />
      <HolderField plan={plan} form={form} inherited={inherited}
        hint={"Optional. Left empty, it's the holder of the first bank it's taken out of" + (inherited ? ` (${inherited}).` : ".")} />
      {planned && (
        <label className="check">
          <input type="checkbox" checked={!!v.stop} onChange={(e) => form.set("stop", e.target.checked)} />
          <span>
            <b>Stop the planned withdrawal from {month}</b>
            <small>{v.stop
              ? `Until now ${fmt(item.amount)} was planned to come out of ${bankName(item.from)} every month. From ${month}, record cash as you take it out. Earlier months keep theirs, and one you've already ticked off stays.`
              : `${fmt(item.amount)} keeps coming out of ${bankName(v.banks[0] || item.from)} every month.`}</small>
          </span>
        </label>
      )}
    </FormModal>
  );
}

/* ---------------- card ---------------- */
/** "June's charges are on the 20 Jun statement; pay by 11 Jul" — from a statement day and the days to pay (see cardCycleDates). */
const payByHint = (v) => {
  const S = Math.min(31, Math.round(numOr(v.statementDay))), n = numOr(v.payDays) >= 1 ? Math.round(numOr(v.payDays)) : PAY_DAYS;
  const JUN = "2026-06", statement = dateInMonth(S <= 15 ? nextM(JUN) : JUN, S);
  return `Leave empty for ${PAY_DAYS}. June's charges are on the ${dayMonthLabel(statement)} statement; pay by ${dayMonthLabel(addDays(statement, n))}.`;
};
export function CardModal({ plan, item, onSave, onClose, onDelete }) {
  const form = useForm(
    { name: str(item?.name), holder: ownHolder(item), bank: item ? item.bank || "" : plan.banks[0]?.id || "", note: str(item?.note), issuer: str(item?.issuer), network: str(item?.network),
      limit: str(item?.limit ?? ""), statementDay: str(item?.statementDay ?? ""), payDays: str(item?.payDays ?? ""), dueDay: str(item?.dueDay ?? "") },
    (v) => ({
      name: validateName(v.name),
      limit: validateAmount(v.limit, { required: false, label: "Credit limit" }),
      statementDay: validateAmount(v.statementDay, { required: false, positive: true, integer: true, max: 31, label: "Day" }),
      payDays: validateAmount(v.payDays, { required: false, positive: true, integer: true, max: 60, label: "Days" }),
      dueDay: validateAmount(v.dueDay, { required: false, positive: true, integer: true, max: 31, label: "Day" }),
    }),
  );
  const save = form.guard((v) => {
    const card = withChoice(withChoice(withChoice({ ...(item || { id: uid("c") }), name: v.name.trim(), bank: v.bank, note: v.note.trim() }, "issuer", v.issuer), "network", v.network),
      "holder", v.holder.trim());
    if (numOr(v.limit) > 0) card.limit = numOr(v.limit); else delete card.limit;
    const whole = (k) => { if (numOr(v[k]) >= 1) card[k] = Math.round(numOr(v[k])); else delete card[k]; };
    whole("statementDay");
    if (card.statementDay) { whole("payDays"); if (card.payDays === PAY_DAYS) delete card.payDays; delete card.dueDay; } // pay-by follows the statement
    else { whole("dueDay"); delete card.payDays; }
    return onSave(card);
  });
  const inherited = bankHolder(plan, form.values.bank);
  return (
    <FormModal title={titleFor(item, "card")} description="Charges build up all month; the total debits the bank you choose, next month."
      submitLabel={item ? "Save" : "Add card"} onSubmit={save} onClose={onClose} onDelete={onDelete}>
      <NameField form={form} placeholder="e.g. HNB Visa" />
      <div className="form-grid">
        <LogoField form={form} name="issuer" label="Issued by" />
        <LogoField form={form} name="network" label="Network" networks />
      </div>
      <BankField plan={plan} form={form} name="bank" label="Bill usually paid from" allowNone noneLabel="No usual bank"
        hint={form.values.bank
          ? "Next month's balance plans the bill from here. You can still pay it from any bank with Move money → Pay a card."
          : "The bill is kept on the card and paid from whichever bank you choose — but no bank's balance plans for it ahead."} />
      <HolderField plan={plan} form={form} inherited={inherited}
        hint={"Optional: whose card it is. Left empty, it's the holder of the bank that pays the bill" + (inherited ? ` (${inherited}).` : ".")} />
      <div className="form-grid">
        <MoneyField form={form} name="limit" label="Credit limit" hint="Optional — shows what's still available." />
        <CountField form={form} name="statementDay" label="Statement date (day of month)" hint="Optional — when the statement is made. Each month's charges go on that month's statement." />
        {numOr(form.values.statementDay) >= 1
          ? <CountField form={form} name="payDays" label="Days to pay after the statement" placeholder={String(PAY_DAYS)} hint={payByHint(form.values)} />
          : <CountField form={form} name="dueDay" label="Pay by (day of month)" hint="Optional — e.g. 25 for the 25th. Set a statement date instead to work it out." />}
      </div>
      <TextField form={form} name="note" label="Note" placeholder="e.g. statement date 20th" />
    </FormModal>
  );
}

/* ---------------- salary (split across banks) ---------------- */
export function IncomeModal({ plan, item, onSave, onClose, onDelete }) {
  const initialSplits = (item?.splits?.length ? item.splits : [{ bank: plan.banks[0]?.id || "", amount: "" }]).map((s) => ({ bank: s.bank || "", amount: str(s.amount) }));
  const form = useForm(
    { name: str(item?.name), splits: initialSplits, variable: item?.variable ? "varies" : "fixed" },
    (v) => ({
      name: validateName(v.name),
      splits: v.splits.length === 0 ? "Add at least one bank." : v.splits.some((s) => !s.bank || validateAmount(s.amount)) ? "Each portion needs a bank and an amount." : "",
    }),
  );
  const splits = form.values.splits;
  const setSplit = (ix, patch) => form.set("splits", splits.map((s, i) => (i === ix ? { ...s, ...patch } : s)));
  const total = splits.reduce((s, x) => s + numOr(x.amount), 0);
  const save = form.guard((v) => onSave({
    ...(item || { id: uid("in"), active: true }), name: v.name.trim(),
    splits: v.splits.map((s) => ({ bank: s.bank, amount: numOr(s.amount) })),
    variable: v.variable === "varies",
  }));
  return (
    <FormModal title={titleFor(item, "salary")} description="A salary can land in several banks. Add a portion for each."
      submitLabel={item ? "Save" : "Add salary"} onSubmit={save} onClose={onClose} onDelete={onDelete}>
      <NameField form={form} placeholder="e.g. Main job" />
      <Field label="Amount" hint={form.values.variable === "varies"
        ? "The amounts below are an estimate. Each month, tick it off and enter what actually came in."
        : "The same every month."}>
        <Select value={form.values.variable} onChange={form.set("variable")}>
          <option value="fixed">Same every month</option>
          <option value="varies">Varies month to month</option>
        </Select>
      </Field>
      {splits.map((sp, ix) => (
        <div className="split-row" key={ix}>
          <Field label={ix === 0 ? "Paid into" : undefined}>
            <Select value={sp.bank} onChange={(e) => setSplit(ix, { bank: e.target.value })} aria-label={"Portion " + (ix + 1) + " bank"}>
              {!sp.bank && <option value="">Choose a bank…</option>}
              {plan.banks.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
            </Select>
          </Field>
          <Field label={ix === 0 ? "Amount" : undefined}>
            <MoneyInput value={sp.amount} placeholder="0.00" aria-label={"Portion " + (ix + 1) + " amount"}
              onChange={(v) => setSplit(ix, { amount: v })} />
          </Field>
          <RemoveButton label="Remove portion" onClick={() => form.set("splits", splits.filter((_, i) => i !== ix))} />
        </div>
      ))}
      {form.errors.splits && <p className="field-err">{form.errors.splits}</p>}
      <div className="sptot">
        <Button size="sm" variant="ghost" onClick={() => form.set("splits", [...splits, { bank: plan.banks[0]?.id || "", amount: "" }])}>+ Add a portion</Button>
        <span>Total <b className="n">{fmt(total)}</b></span>
      </div>
    </FormModal>
  );
}

/* ---------------- recurring item (every month) ---------------- */
export function RecurringModal({ plan, item, startMonth, onSave, onClose, onDelete }) {
  const form = useForm(
    {
      name: str(item?.name), amount: str(item?.amount ?? ""), flow: item?.flow || "out", budget: item?.budget ? "budget" : "one",
      via: !item ? defaultVia(plan) : item.via ? encodeVia(item.via) : (item.flow || "out") === "out" ? CHOOSE : "", to: item?.to || "",
      also: (item?.also || []).map(encodeVia),
      month: item ? item.startMonth || "" : startMonth || "", day: str(item?.day ?? ""),
    },
    (v) => ({
      name: validateName(v.name), amount: validateAmount(v.amount), via: validateVia(v.via, v.flow === "out"),
      day: validateDay(v.day, "Due day"),
      to: v.flow === "move" && !v.to ? "Choose the bank it moves into." : v.flow === "move" && v.via === "bank|" + v.to ? "Pick a different bank." : "",
    }),
  );
  const save = form.guard((v) => {
    const next = { ...(item || { id: uid("t"), active: true }), name: v.name.trim(), amount: numOr(v.amount), via: viaOrChoose(v.via), flow: v.flow };
    if (!next.via) delete next.via; // choose when paying
    if (v.flow === "move") next.to = v.to; else delete next.to;
    if (v.flow === "out" && v.budget === "budget") next.budget = true; else delete next.budget;
    const also = next.budget && next.via ? decodeAlso(v.also, v.via) : []; // paid however you choose: any account anyway
    if (also.length) next.also = also; else delete next.also;
    if (v.month) next.startMonth = v.month; else delete next.startMonth;
    if (numOr(v.day) >= 1) next.day = Math.round(numOr(v.day)); else delete next.day;
    return onSave(next);
  });
  return (
    <FormModal title={titleFor(item, "monthly item")} description="Repeats every month from the month it starts in (or every month, if it has none)."
      submitLabel={item ? "Save" : "Add item"} onSubmit={save} onClose={onClose} onDelete={onDelete}>
      <NameField form={form} placeholder="e.g. Electricity" />
      <div className="form-grid">
        <Field label="Kind">
          <Select value={form.values.flow} onChange={form.set("flow")}>
            <option value="out">Spend</option>
            <option value="in">Receive</option>
            <option value="move">Move between my banks</option>
          </Select>
        </Field>
        <MoneyField form={form} label={form.values.flow === "out" && form.values.budget === "budget" ? "Budget each month" : "Amount each month"} />
        {form.values.flow === "out" && <PaidHowField form={form} />}
        <PaymentMethodField plan={plan} form={form} label={form.values.flow === "in" ? "Received into" : form.values.flow === "move" ? "Move from" : "Pay with"}
          choose={form.values.flow === "out"} />
        {form.values.flow === "move" && <BankField plan={plan} form={form} name="to" label="Move into" />}
        <MonthField form={form} label="Starts in" none="Every month" choices={monthChoices(plan, { around: startMonth, keep: form.values.month })} />
        <CountField form={form} name="day" label="Due day" placeholder="optional" hint="Day of the month it's due." />
      </div>
      {form.values.flow === "out" && form.values.budget === "budget" && form.values.via !== CHOOSE && <AlsoPaidWithField plan={plan} form={form} primary={form.values.via} />}
    </FormModal>
  );
}

/* ---------------- installment / loan / lease ---------------- */
export const INST_PLACEHOLDER = { installment: "e.g. Laptop", loan: "e.g. Housing loan", lease: "e.g. Car lease" };

export const installmentDefaults = (plan, startMonth, item) => ({
  name: str(item?.name),
  itype: item?.type || "installment",
  mode: item?.mode || "term",
  total: str(item?.total ?? ""),
  months: str(item?.months ?? 12),
  // a fixed-term plan stores the total; show its monthly slice alongside
  monthly: item?.mode === "term" && N(item.total) > 0 && N(item.months) > 0 ? (Math.round((item.total / item.months) * 100) / 100).toFixed(2) : str(item?.monthly ?? ""),
  lead: "total",
  prepaid: str(item?.prepaid ?? ""),
  month: item?.startMonth || startMonth || firstMonth(plan), // the month of its first payment
  day: str(item?.day ?? ""),
  via: item ? encodeVia(item.via) : defaultVia(plan),
  auto: item?.auto ? "auto" : "manual",
});

export const validateInstallment = (v, _plan) => ({
  name: validateName(v.name),
  total: validateAmount(v.total, { positive: true, label: "Total" }),
  months: v.mode === "term" ? validateAmount(v.months, { positive: true, integer: true, max: 600, label: "Months" }) : "",
  monthly: v.mode === "open" ? validateAmount(v.monthly, { positive: true, label: "Monthly amount" }) : "",
  prepaid: v.mode === "open" ? validateAmount(v.prepaid, { required: false, label: "Already paid" }) || (numOr(v.prepaid) >= numOr(v.total) && numOr(v.total) > 0 ? "Already paid must be less than the total." : "") : "",
  month: validateMonth(v.month), // may be before the plan: earlier months count as paid
  day: validateDay(v.day, "Due day"),
  via: validateVia(v.via),
});

/** The installment a form describes: it starts in the month picked for its first payment. */
export const installmentFromForm = (_plan, v, item) => {
  const base = { ...(item || { id: uid("i") }), name: v.name.trim(), mode: v.mode, total: numOr(v.total), startMonth: v.month, via: decodeVia(v.via) };
  if (numOr(v.day) >= 1) base.day = Math.round(numOr(v.day)); else delete base.day;
  if (v.mode === "term") { base.months = Math.round(numOr(v.months, 1)); delete base.monthly; delete base.prepaid; }
  else { base.monthly = numOr(v.monthly); base.prepaid = numOr(v.prepaid); delete base.months; }
  if (v.auto === "auto") base.auto = true; else delete base.auto;
  if (v.itype && v.itype !== "installment") base.type = v.itype; else delete base.type;
  return base;
};

export function InstallmentModal({ plan, item, startMonth, onSave, onClose, onDelete }) {
  const form = useForm(installmentDefaults(plan, startMonth, item), (v) => validateInstallment(v, plan));
  const save = form.guard((v) => onSave(installmentFromForm(plan, v, item)));
  const type = instType(form.values.itype);
  return (
    <FormModal title={titleFor(item, type.noun)} description="Set it once. It's added to each month automatically and drops off when paid."
      submitLabel={item ? "Save" : "Add " + type.noun} onSubmit={save} onClose={onClose} onDelete={onDelete}>
      <NameField form={form} placeholder={INST_PLACEHOLDER[type.value]} />
      <PaymentMethodField plan={plan} form={form} />
      <InstallmentFields form={form} plan={plan} />
    </FormModal>
  );
}

/** An account's description, after whose it is (its own holder, or its bank's). */
const withHolder = (plan, kind, o, text) => { const h = holderOf(plan, kind, o); return h ? h + " · " + text : text; };

/** Short one-line description of an item for list views. */
export const describe = {
  banks: (plan, b) => ({ sub: withHolder(plan, "bank", b, b.note || "Bank account"), amount: N(b.opening) ? "start " + fmt(b.opening) : "" }),
  incomes: (plan, i) => ({
    sub: (i.splits || []).map((s) => (plan.banks.find((b) => b.id === s.bank) || {}).name || "—").join(" + ") + (i.variable ? " · varies" : ""),
    amount: (i.variable ? "≈ " : "") + fmt((i.splits || []).reduce((s, x) => s + N(x.amount), 0)),
  }),
  wallets: (plan, w) => ({
    sub: withHolder(plan, "cash", w, "Taken out of " + (walletBanks(plan, w).map((id) => plan.banks.find((b) => b.id === id).name).join(", ") || "—")),
    amount: N(w.amount) > 0 ? fmt(w.amount) + " / month planned" : "",
  }),
  cards: (plan, c) => {
    const { issuer, network } = cardLogoIds(plan, c);
    const kind = [bankInfo(issuer)?.name, networkInfo(network)?.name].filter(Boolean).join(" ");
    return { sub: withHolder(plan, "card", c, (kind ? kind + " · " : "") + "Billed to " + ((plan.banks.find((b) => b.id === c.bank) || {}).name || "no bank")
      + (c.statementDay ? " · statement " + ordinal(c.statementDay) : c.dueDay ? " · pay by " + ordinal(c.dueDay) : "") + (c.note ? " · " + c.note : "")), amount: N(c.limit) > 0 ? "limit " + fmt(c.limit) : "" };
  },
  templates: (plan, t, viaLabel) => ({
    sub: (t.flow === "move" ? viaLabel(plan, t.via) + " → " + ((plan.banks.find((b) => b.id === t.to) || {}).name || "—")
      : (t.flow === "in" ? "Receive · " : "") + (t.via ? viaLabel(plan, t.via) : "Choose when paying"))
      + (t.budget && t.also && t.also.length ? " · also " + t.also.map((v) => viaLabel(plan, v).replace(/^\w+ · /, "")).join(", ") : "")
      + (t.budget ? " · budget" : "") + (t.day ? " · due " + ordinal(t.day) : "") + (t.startMonth ? " · from " + mShort(t.startMonth) : ""),
    amount: (t.budget ? "≤ " : "") + fmt(t.amount),
  }),
  installments: (plan, it, viaLabel) => ({
    sub: (it.type ? instType(it).label + " · " : "") + viaLabel(plan, it.via) + " · " + (it.mode === "term" ? it.months + " months" : fmt(it.monthly) + " / month") + " from " + mShort(it.startMonth) + (it.day ? " · due " + ordinal(it.day) : "") + (it.auto ? " · auto-debit" : ""),
    amount: fmt(it.total),
  }),
};
