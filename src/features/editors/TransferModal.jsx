import React, { useEffect } from "react";
import { Combobox, Field, FormModal, Segmented, Select } from "../../components/ui";
import { useForm } from "../../hooks/useForm";
import {
  defaultDateFor, fmt, isMonthKey, mLabel, mShort, numOr, computeMonth, paidSpending, statementName, val, viaLabel, walletBanks,
} from "../../domain";
import { validateAmount, validateDate, validateMonth } from "../../lib/validation";
import { DateField, MoneyField, MonthField, TextField, dateRule, minDateFor, monthChoices, statementHint } from "./fields";

export const TRANSFER_KINDS = [
  { value: "cash", label: "Get cash", hint: "Bank → cash" },
  { value: "deposit", label: "Deposit", hint: "Cash → bank" },
  { value: "bank", label: "Bank to bank", hint: "Between your banks" },
  { value: "card", label: "Pay a card", hint: "Bank → card" },
  { value: "in", label: "Money in", hint: "Gift, sale, side income" },
  { value: "back", label: "Money back", hint: "Refund, claim, payback" },
];
const FROM_OUTSIDE = new Set(["in", "back"]);

const OUTSIDE = "outside";
const ref = (s) => { if (!s || s === OUTSIDE) return null; const [kind, id] = s.split("|"); return { kind, id }; };
const options = (kind, list) => list.map((x) => <option key={x.id} value={kind + "|" + x.id}>{x.name}</option>);

/** The banks a cash pot ("cash|<id>") is taken out of, its first one first. */
const potBanks = (plan, pot) => {
  const r = ref(pot), w = r && r.kind === "cash" && plan.wallets.find((x) => x.id === r.id);
  return w ? walletBanks(plan, w) : [];
};
/** `current` ("bank|<id>") if cash pot `pot` is taken out of it, else the pot's first bank (or `current` when it has none). */
const potBank = (plan, pot, current) => {
  const ids = potBanks(plan, pot);
  return !ids.length || ids.some((id) => "bank|" + id === current) ? current : "bank|" + ids[0];
};

/** Sensible starting accounts for each kind. */
function defaults(plan, kind) {
  const b0 = plan.banks[0], b1 = plan.banks[1] || plan.banks[0], w0 = plan.wallets[0], c0 = plan.cards[0];
  const bank = (b) => (b ? "bank|" + b.id : "");
  const pot = w0 ? "cash|" + w0.id : "";
  switch (kind) {
    case "cash": return { from: potBank(plan, pot, bank(b0)), to: pot };
    case "deposit": return { from: pot, to: potBank(plan, pot, bank(b0)) };
    case "bank": return { from: bank(b0), to: bank(b1 !== b0 ? b1 : null) };
    case "card": return { from: bank(plan.banks.find((b) => b.id === c0?.bank) || b0), to: c0 ? "card|" + c0.id : "" };
    default: return { from: OUTSIDE, to: bank(b0) || (w0 ? "cash|" + w0.id : "") }; // money in / money back
  }
}

/** What's outstanding on a card in month `mk`: what's left of the bill due that month, otherwise what it owes. */
export function cardOutstanding(plan, cardRef, mk) {
  const to = typeof cardRef === "string" ? ref(cardRef) : cardRef;
  if (!to || to.kind !== "card" || !isMonthKey(mk) || !plan.months[mk]) return 0;
  const card = computeMonth(plan, mk).cards.find((c) => c.o.id === to.id);
  if (!card) return 0;
  return card.bill && card.bill.left > 0.005 ? card.bill.left : Math.max(0, card.owed || 0);
}

/** What a card payment will do: the bill it settles first, the rest paid ahead. */
function cardPreview(plan, v) {
  const to = ref(v.to), amount = numOr(v.amount), mk = v.month;
  if (!to || to.kind !== "card" || !(amount > 0) || !isMonthKey(mk)) return null;
  if (!plan.months[mk]) return `It's in ${mLabel(mk)}, which isn't started yet — it starts when you save.`;
  const card = computeMonth(plan, mk).cards.find((c) => c.o.id === to.id);
  const bill = card && card.bill; // on the bank's side, or carried on the card when it has no bank
  const owed = bill ? bill.left : 0;
  const toBill = Math.min(amount, owed), ahead = amount - toBill;
  const name = bill && bill.cycle ? statementName(bill.cycle) : mShort(mk) + " bill"; // the statement the payment goes to
  const parts = [];
  if (owed > 0.005) parts.push(toBill >= owed - 0.005 ? `Settles the ${name} (${fmt(owed)}).` : `Pays ${fmt(toBill)} of the ${name} — ${fmt(owed - toBill)} still to pay.`);
  else parts.push(bill ? `The ${name} is already paid.` : `No bill is due in ${mShort(mk)}.`);
  if (ahead > 0.005) parts.push(`${fmt(ahead)} is paid ahead, so the next bill drops to ${fmt(Math.max(0, (card ? card.due : 0) - ahead))}.`);
  return parts.join(" ");
}

/** Payments that money back can be for, up to the month being viewed or the one picked. Option value: "<month>|<line key>". */
function backOptions(plan, monthKey, month) {
  const upTo = isMonthKey(month) && month > monthKey ? month : monthKey;
  return paidSpending(plan, upTo).map((l) => ({
    value: l.month + "|" + l.key, line: l, label: l.label,
    sub: mLabel(l.month) + " · " + viaLabel(plan, { kind: l.kind, id: l.id }) + (l.back ? " · " + fmt(l.back) + " already back" : ""),
    meta: fmt(val(l)),
  }));
}

/** What the money back does to the payment's cost. */
function backPreview(picked, amount) {
  if (!picked || !(amount > 0)) return null;
  const { line } = picked, cost = val(line), before = Math.max(0, cost - (line.back || 0));
  return `“${line.label}” (${mLabel(line.month)}) then costs you ${fmt(Math.max(0, before - amount))} instead of ${fmt(before)}.`
    + (amount > before + 0.005 ? " That's more than it cost — only what it cost is taken off." : "");
}

const DESCRIPTION = {
  in: "Money that isn't a salary — a gift, a sale, side income. It counts as other income.",
  back: "Money back for something you paid — a refund, an insurance claim, someone paying you back. It lowers what that payment cost.",
};

/**
 * Record money moving: cash out of a bank, a deposit, bank to bank, paying a card, money in from
 * outside, or money back for a payment. Settled as soon as it's saved, in the month picked for it.
 * onSave({kind, monthKey, from: {kind,id}|null, to: {kind,id}, amount, date, note})
 *  — kind "back" adds {forMonth, line}: the payment it's money back for.
 */
export function TransferModal({ plan, monthKey, initialKind = "cash", initialTo, onSave, onClose }) {
  const minDate = minDateFor(plan);
  const start = { ...defaults(plan, initialKind), ...(initialTo ? { to: initialTo } : {}) };
  if (initialKind === "card" && initialTo) { // pay from the card's usual bank, when it has one
    const c = plan.cards.find((x) => "card|" + x.id === initialTo);
    if (c && c.bank) start.from = "bank|" + c.bank;
  }
  const form = useForm(
    { kind: initialKind, ...start, amount: "", autoAmount: true, month: monthKey, date: defaultDateFor(monthKey), note: "", forLine: "", forText: "" },
    (v) => ({
      from: FROM_OUTSIDE.has(v.kind) ? "" : !v.from ? "Choose where it comes from." : v.from === v.to ? "Pick two different accounts." : "",
      to: v.to ? "" : "Choose where it goes.",
      forLine: v.kind === "back" && !backOptions(plan, monthKey, v.month).some((o) => o.value === v.forLine) ? "Choose the payment it's money back for." : "",
      amount: validateAmount(v.amount, { positive: true }),
      month: validateMonth(v.month),
      date: validateDate(v.date, dateRule(plan)),
    }),
  );
  const v = form.values;

  // paying a card: fill in what's outstanding, until you type your own amount
  const owing = v.kind === "card" ? cardOutstanding(plan, v.to, v.month) : 0;
  useEffect(() => {
    if (v.kind !== "card" || !v.autoAmount) return;
    const next = owing > 0.005 ? owing.toFixed(2) : "";
    if (next !== v.amount) form.setValues((vals) => ({ ...vals, amount: next }));
  }, [v.kind, v.autoAmount, owing]); // eslint-disable-line react-hooks/exhaustive-deps
  const setKind = (k) => { form.set("kind", k); const d = defaults(plan, k); form.set("from", d.from); form.set("to", d.to); };

  // money back: what it's for, and back into the account that paid it
  const forOptions = v.kind === "back" ? backOptions(plan, monthKey, v.month) : [];
  const picked = forOptions.find((o) => o.value === v.forLine);
  const pickFor = (o) => form.setValues((vals) => ({ ...vals, forLine: o.value, forText: o.label, to: o.line.kind + "|" + o.line.id }));

  const banks = options("bank", plan.banks), wallets = options("cash", plan.wallets), cards = options("card", plan.cards);
  /** Banks for cash pot `pot`: the ones it's taken out of first, then the others. */
  const potBankOptions = (pot) => {
    const mine = potBanks(plan, pot);
    if (!mine.length || mine.length === plan.banks.length) return banks;
    const w = plan.wallets.find((x) => "cash|" + x.id === pot);
    return [...group(`${w.name} is taken out of`, options("bank", mine.map((id) => plan.banks.find((b) => b.id === id)))),
      ...group("Other banks", options("bank", plan.banks.filter((b) => !mine.includes(b.id))))];
  };
  /** Pick another cash pot: its bank goes with it (`side`: the bank field), unless it's one of the pot's own. */
  const pickPot = (name, side) => (e) => {
    const pot = e.target.value;
    form.setValues((vals) => ({ ...vals, [name]: pot, [side]: potBank(plan, pot, vals[side]) }));
  };
  const pick = (name, label, options, { hint, onChange } = {}) => (
    <Field label={label} error={form.errors[name]} hint={hint}>
      <Select value={v[name] || ""} onChange={onChange || form.set(name)}>
        {!v[name] && <option value="">Choose…</option>}
        {options}
      </Select>
    </Field>
  );
  const group = (label, opts) => (opts.length ? [<optgroup key={label} label={label}>{opts}</optgroup>] : []);
  const missing = { cash: !plan.wallets.length && "Add a cash pot in Setup first.", deposit: !plan.wallets.length && "Add a cash pot in Setup first.", card: !plan.cards.length && "Add a card in Setup first." }[v.kind];

  const save = form.guard((vals) => {
    const from = FROM_OUTSIDE.has(vals.kind) ? null : ref(vals.from), to = ref(vals.to);
    const base = { kind: vals.kind, monthKey: vals.month, from, to, amount: numOr(vals.amount), date: vals.date, note: vals.note.trim() };
    if (vals.kind !== "back") return onSave(base);
    const { line } = backOptions(plan, monthKey, vals.month).find((o) => o.value === vals.forLine);
    return onSave({ ...base, forMonth: line.month, line });
  });
  const preview = v.kind === "card" ? cardPreview(plan, v) : v.kind === "back" ? backPreview(picked, numOr(v.amount)) : null;

  return (
    <FormModal title="Move money" description={DESCRIPTION[v.kind] || "Record money moving between your accounts, or coming in from outside. It's counted straight away."}
      submitLabel={v.kind === "card" ? "Pay card" : "Record"} onSubmit={save} onClose={onClose}>
      <Segmented className="wrap" label="What happened" options={TRANSFER_KINDS} value={v.kind} onChange={setKind} />
      {missing && <p className="field-err">{missing}</p>}
      {v.kind === "back" && (
        <Field label="Money back for" error={form.errors.forLine}
          hint={picked ? `Cost ${fmt(val(picked.line))}` + (picked.line.back ? ` · ${fmt(picked.line.back)} already paid back` : "") : undefined}>
          <Combobox
            autoFocus
            options={forOptions}
            value={v.forLine}
            text={v.forText}
            placeholder="Search what it pays back…"
            emptyText="Nothing paid in the last 12 months"
            onTextChange={(t) => form.setValues((vals) => ({ ...vals, forText: t, forLine: "" }))}
            onSelect={pickFor}
          />
        </Field>
      )}
      <div className="form-grid">
        {v.kind === "cash" && <>{pick("from", "From bank", potBankOptions(v.to))}{pick("to", "Into cash", wallets, { onChange: pickPot("to", "from") })}</>}
        {v.kind === "deposit" && <>{pick("from", "From cash", wallets, { onChange: pickPot("from", "to") })}{pick("to", "Into bank", potBankOptions(v.from))}</>}
        {v.kind === "bank" && <>{pick("from", "From bank", banks)}{pick("to", "Into bank", banks)}</>}
        {v.kind === "card" && <>{pick("to", "Card", cards)}{pick("from", "Paid from bank", banks)}</>}
        {v.kind === "in" && pick("to", "Into", [...group("Banks", banks), ...group("Cash", wallets)])}
        {v.kind === "back" && pick("to", "Back into", [...group("Banks", banks), ...group("Cash", wallets), ...group("Cards", cards)],
          { hint: ref(v.to)?.kind === "card" ? "A refund onto the card lowers its statement." : undefined })}
        <MoneyField form={form} label="Amount" onChange={(a) => form.setValues((vals) => (a === vals.amount ? vals : { ...vals, amount: a, autoAmount: false }))}
          hint={v.kind === "card" && owing > 0.005 ? (v.autoAmount ? `Outstanding: ${fmt(owing)}` : <>Outstanding {fmt(owing)} · <button type="button" className="linkish" onClick={() => form.set("autoAmount", true)}>use it</button></>) : undefined} />
        <MonthField form={form} label="Month" choices={monthChoices(plan, { around: monthKey, keep: v.month })}
          hint={v.kind === "back" ? statementHint(plan, ref(v.to), v.month) : undefined} />
        <DateField form={form} label="Date" min={minDate} />
      </div>
      {preview && <div className="preview">{preview}</div>}
      <TextField form={form} name="note" label="Note"
        placeholder={v.kind === "back" ? "e.g. Insurance claim, Kasun paid back" : v.kind === "in" ? "e.g. Sold the old bike" : "optional"} />
    </FormModal>
  );
}
