import React from "react";
import { Combobox, Field, FormModal, RemoveButton, Segmented } from "../../components/ui";
import { useForm } from "../../hooks/useForm";
import {
  dayMonthLabel, defaultDateFor, fmt, instType, isDateISO, isMonthKey, isPayable, lines, mLabel, numOr, ordinal, recentVias, todayISO, uid, viaLabel,
} from "../../domain";
import { validateAmount, validateDate, validateDay, validateMonth, validateName } from "../../lib/validation";
import {
  AlsoPaidWithField, CountField, DateField, InstallmentFields, MoneyField, MonthField, NameField, PaidHowField, PaymentMethodField, TextField,
  CHOOSE, dateRule, decodeAlso, decodeVia, defaultVia, encodeVia, minDateFor, monthChoices, statementHint, validateVia, viaOrChoose,
} from "./fields";
import { INST_PLACEHOLDER, installmentDefaults, installmentFromForm, validateInstallment } from "./itemModals";

/** Month `mk`'s payments that can be recorded as paid: bills, installments, one-time payments. Each carries its `month`. */
const payableIn = (plan, mk) => (isMonthKey(mk) ? lines(plan, mk).filter(isPayable).map((l) => ({ ...l, month: mk })) : []);

/** Already-paid parts of a line, each removable. */
function PartsSoFar({ plan, line, onRemove }) {
  if (!line.payments || !line.payments.length) return null;
  return (
    <div className="parts">
      <div className="parts-h">
        <span>{line.budget ? "Spent so far" : "Paid so far"}</span>
        <b className="n">{fmt(line.paid)} <span className="mut">of {fmt(line.plan)}{line.over ? " · " + fmt(line.paid - line.plan) + " over" : ""}</span></b>
      </div>
      <div className={"bar" + (line.over ? " over" : "")}><i style={{ width: Math.min(100, (line.paid / (Number(line.plan) || 1)) * 100) + "%" }} /></div>
      {line.payments.map((p) => (
        <div className="part" key={p.id}>
          <span>{isDateISO(p.date) ? dayMonthLabel(p.date) : "—"}</span>
          <span className="mut">{p.note ? <>{p.note} · </> : null}{viaLabel(plan, p.via || { kind: line.kind, id: line.id })}</span>
          <b className="n">{fmt(p.amount)}</b>
          {onRemove && <RemoveButton label={`Remove the ${fmt(p.amount)} part`} onClick={() => onRemove(line, p)} />}
        </div>
      ))}
    </div>
  );
}

/**
 * Record a payment. Pick the month, then search its bills, installments and scheduled
 * one-time payments and pay one — in full or one part of it (real amount,
 * method, date) — or type something new to record it as a one-time payment
 * (scheduled if the date is ahead).
 * `fixedLine` skips the search and the month (ticking a line on the Month page): it's paid in `monthKey`.
 *
 * A payment is recorded in the month picked for it, whatever its date.
 *
 * onSave({type: "pay", monthKey, line, payment: {amount, via, date, settle, note?}})
 *      | ({type: "once", monthKey, item: {name, amount, kind, targetId, date, paid}})
 * onRemovePart(line, part)? — remove an already-recorded part (line.month: its month, when not `monthKey`).
 */
export function RecordPaymentModal({ plan, monthKey, fixedLine, onSave, onRemovePart, onClose }) {
  const minDate = minDateFor(plan);
  // what's left of a bill, or the whole amount again; a budget's payments vary, so start empty
  const rest = (l) => (l.budget ? "" : String(l.remaining > 0.005 ? l.remaining : l.actual ?? l.plan));
  const start = { month: monthKey, date: defaultDateFor(monthKey), settle: "", note: "" };
  // a line's own method; for one paid however you choose, the one it was paid with last (or nothing yet)
  const viaFor = (l, k) => (l.kind ? l.kind + "|" + l.id : encodeVia(recentVias(plan, l.key, k)[0]));
  const form = useForm(
    fixedLine
      ? { ...start, text: fixedLine.label, line: fixedLine.key, amount: rest(fixedLine), via: viaFor(fixedLine, monthKey) }
      : { ...start, text: "", line: "", amount: "", via: defaultVia(plan) },
    (v) => ({
      text: validateName(v.text, "What for")
        || (v.line && !payableIn(plan, v.month).some((l) => l.key === v.line) ? `Not in ${mLabel(v.month)} — pick again or change the month.` : ""),
      amount: validateAmount(v.amount, { positive: true, label: "Amount" }),
      via: v.via ? "" : "Choose how it was paid.",
      month: validateMonth(v.month),
      date: validateDate(v.date, dateRule(plan)),
    }),
  );
  const v = form.values;
  const mk = v.month;
  const due = payableIn(plan, mk);
  const selected = due.find((l) => l.key === v.line);
  const ahead = isDateISO(v.date) && v.date > todayISO();
  const amount = numOr(v.amount);
  const left = selected ? (selected.remaining > 0.005 ? selected.remaining : Number(selected.actual ?? selected.plan) || 0) : 0;
  const budget = !!(selected && selected.budget);
  const spent = selected ? selected.paid || 0 : 0;
  const settles = selected && (v.settle === "" ? !budget && amount >= left - 0.005 : v.settle === "yes"); // a budget closes only when you say so
  const recent = selected && !selected.kind ? recentVias(plan, selected.key, mk).map(encodeVia) : []; // paid however you choose

  const options = due.map((l) => ({
    value: l.key,
    label: l.label,
    sub: (l.kind ? viaLabel(plan, { kind: l.kind, id: l.id }) : "Choose when paying") + (l.tag ? " · " + l.tag : ""),
    meta: l.budget
      ? (l.over ? fmt(l.paid - l.plan) + " over" : fmt(Math.max(0, l.plan - (l.paid || 0))) + " left")
      : l.done ? "paid · " + fmt(l.paid || l.actual || l.plan) : l.paid > 0 ? fmt(l.remaining) + " left" : fmt(l.plan),
  }));

  const pick = (o) => {
    const l = due.find((x) => x.key === o.value);
    form.setValues((vals) => ({ ...vals, text: l.label, line: l.key, amount: rest(l), via: viaFor(l, vals.month), settle: "" }));
  };

  const save = form.guard((vals) => {
    if (selected) return onSave({ type: "pay", monthKey: vals.month, line: selected, payment: { amount: numOr(vals.amount), via: decodeVia(vals.via), date: vals.date, settle: !!settles, ...(budget && vals.note.trim() ? { note: vals.note.trim() } : {}) } });
    const via = decodeVia(vals.via);
    return onSave({
      type: "once", monthKey: vals.month,
      item: { name: vals.text.trim(), amount: numOr(vals.amount), kind: via.kind, targetId: via.id, date: vals.date, paid: vals.date <= todayISO() },
    });
  });

  const description = !isMonthKey(mk) ? "Pick a month."
    : budget ? `Adds a payment to “${selected.label}” — ${fmt(spent + amount)} of the ${fmt(selected.plan)} budget spent in ${mLabel(mk)}`
      + (spent + amount > Number(selected.plan) + 0.005 ? ` (${fmt(spent + amount - selected.plan)} over).` : ".")
    : selected ? (settles
      ? `Marks “${selected.label}” paid in ${mLabel(mk)}.`
      : `Records part of “${selected.label}” — ${fmt(Math.max(0, left - amount))} will still be left to pay in ${mLabel(mk)}.`)
      : v.text.trim() ? `${ahead ? "Schedules" : "Records"} a new one-time payment in ${mLabel(mk)}.`
        : `Search ${mLabel(mk)}'s bills and installments, or type something new.`;

  return (
    <FormModal title={fixedLine ? `Pay “${fixedLine.label}”` : "Record payment"} description={description} onSubmit={save} onClose={onClose}
      submitLabel={budget ? "Add payment" : selected ? (settles ? "Mark paid" : "Record part payment") : ahead ? "Schedule payment" : "Record payment"}>
      {!fixedLine && (
        <Field label="What for" error={form.errors.text}
          hint={selected ? undefined : v.text.trim() ? "Not in your plan — it'll be added as a one-time payment." : undefined}>
          <Combobox
            autoFocus
            options={options}
            value={v.line}
            text={v.text}
            placeholder="Search, or type a new payment…"
            emptyText={`Nothing due in ${mLabel(mk)} yet`}
            onTextChange={(t) => form.setValues((vals) => ({ ...vals, text: t, line: "" }))}
            onSelect={pick}
            onCreate={(t) => form.setValues((vals) => ({ ...vals, text: t, line: "" }))}
            createLabel={(t) => `New payment “${t}”`}
          />
        </Field>
      )}
      {selected && <PartsSoFar plan={plan} line={selected} onRemove={onRemovePart} />}
      <div className="form-grid">
        <MoneyField form={form} label={budget
          ? (selected.over ? `Amount paid · ${fmt(selected.paid - selected.plan)} over budget` : `Amount paid · ${fmt(Math.max(0, selected.plan - spent))} left in budget`)
          : selected ? (selected.paid > 0 && !selected.done ? `Amount paid now · ${fmt(left)} left` : "Amount paid") : "Amount"} />
        <PaymentMethodField plan={plan} form={form} label="Paid with"
          hint={statementHint(plan, decodeVia(v.via), mk) || (selected && !selected.kind ? "Any account — it goes into the one you pick, for this month." : undefined)}
          preferred={recent.length ? recent : budget && selected.also ? [encodeVia(selected), ...selected.also.map(encodeVia)] : undefined}
          preferredLabel={recent.length ? "Recently used" : budget ? `For ${selected.label}` : undefined} />
        {!fixedLine && <MonthField form={form} label="Month" choices={monthChoices(plan, { around: monthKey, keep: v.month })} />}
        <DateField form={form} label="Date" min={minDate}
          hint={ahead && !selected ? "In the future — saved as scheduled, not paid." : undefined} />
      </div>
      {budget && <TextField form={form} name="note" label="Note" placeholder="optional — e.g. Keells, new bat" />}
      {selected && (
        <label className="check">
          <input type="checkbox" checked={!!settles} onChange={(e) => form.set("settle", e.target.checked ? "yes" : "no")} />
          {budget ? (
            <span>
              <b>That's all for {mLabel(mk)}</b>
              <small>{settles
                ? (spent + amount < Number(selected.plan) - 0.005 ? `Closes the budget — the unspent ${fmt(selected.plan - spent - amount)} is no longer set aside.` : "Closes the budget for this month.")
                : "Leave unticked while you're still spending — the rest of the budget stays set aside."}</small>
            </span>
          ) : (
            <span>
              <b>This settles it</b>
              <small>{settles
                ? (amount < left - 0.005 ? `Marked paid even though ${fmt(left - amount)} less than ${selected.paid > 0 ? "what was left" : "planned"}.` : "Nothing more to pay this month.")
                : "Leave unticked to pay the rest later — it stays open with what's left."}</small>
            </span>
          )}
        </label>
      )}
    </FormModal>
  );
}

const TYPES = [
  { value: "monthly", label: "Every month", hint: "Recurring bill" },
  { value: "installment", label: "Installment / loan", hint: "Paid off monthly" },
  { value: "maybe", label: "What if…", hint: "See if it fits a month" },
];

function describeStart(v) {
  if (!isMonthKey(v.month)) return "Pick a month.";
  const day = Math.round(numOr(v.day)), on = day >= 1 && day <= 31 ? ` on the ${ordinal(day)}` : "";
  if (v.type === "maybe") return `Counted in ${mLabel(v.month)}'s balances as a what-if, so you can see whether it fits. Keep it or drop it afterwards.`;
  if (v.type === "monthly" && v.budget === "budget") return `A budget every month from ${mLabel(v.month)}. Earlier months aren't changed.`;
  if (v.type === "monthly") return `Every month from ${mLabel(v.month)}${on ? ", due" + on : ""}. Earlier months aren't changed.`;
  return `First payment in ${mLabel(v.month)}${on}, then monthly.`;
}

/**
 * Set up a new expense that repeats (every month, or an installment), or try a
 * one-time what-if in a month to see whether it fits. `monthlyOnly`: just a monthly item (from the
 * Budgets page), a budget to start with or a bill paid at once.
 * onSave({type: "monthly" | "installment", item})
 *      | ({type: "maybe", monthKey, item: {name, amount, kind, targetId, date}})
 */
export function NewExpenseModal({ plan, monthKey, initialType = "monthly", monthlyOnly = false, onSave, onClose }) {
  const minDate = minDateFor(plan);
  const form = useForm(
    { type: monthlyOnly ? "monthly" : initialType, amount: "", budget: monthlyOnly ? "budget" : "one", also: [], ...installmentDefaults(plan, monthKey), date: defaultDateFor(monthKey) },
    (v) => (v.type === "installment"
      ? validateInstallment(v, plan)
      : {
        name: validateName(v.name),
        amount: validateAmount(v.amount, { positive: true }),
        via: validateVia(v.via, v.type === "monthly"),
        month: validateMonth(v.month),
        day: v.type === "monthly" && v.budget !== "budget" ? validateDay(v.day, "Due day") : "",
        date: v.type === "maybe" ? validateDate(v.date, dateRule(plan)) : "",
      }),
  );
  const v = form.values;
  const choices = monthChoices(plan, { around: monthKey, keep: v.month });
  const isBudget = v.type === "monthly" && v.budget === "budget";

  const save = form.guard((vals) => {
    if (vals.type === "installment") return onSave({ type: vals.type, item: installmentFromForm(plan, vals) });
    if (vals.type === "maybe") {
      const via = decodeVia(vals.via);
      return onSave({ type: "maybe", monthKey: vals.month, item: { name: vals.name.trim(), amount: numOr(vals.amount), kind: via.kind, targetId: via.id, date: vals.date } });
    }
    const day = Math.round(numOr(vals.day));
    const via = viaOrChoose(vals.via); // null: choose when paying
    return onSave({
      type: vals.type,
      item: {
        id: uid("t"), name: vals.name.trim(), amount: numOr(vals.amount), ...(via ? { via } : {}), flow: "out", active: true, startMonth: vals.month,
        ...(vals.budget === "budget" ? { budget: true, ...(via && decodeAlso(vals.also, vals.via).length ? { also: decodeAlso(vals.also, vals.via) } : {}) } : day >= 1 ? { day } : {}),
      },
    });
  });

  return (
    <FormModal title={monthlyOnly ? (isBudget ? "New budget" : "New bill") : "New expense"} description={describeStart(v)} onSubmit={save} onClose={onClose}
      submitLabel={monthlyOnly ? (isBudget ? "Add budget" : "Add bill") : v.type === "installment" ? "Add " + instType(v.itype).noun : v.type === "maybe" ? "Try it" : "Add expense"}>
      {!monthlyOnly && <Segmented label="Expense type" options={TYPES} value={v.type} onChange={(t) => form.set("type", t)} />}
      <NameField form={form} label="What for" placeholder={v.type === "installment" ? INST_PLACEHOLDER[instType(v.itype).value] : v.type === "maybe" ? "e.g. New phone" : v.budget === "budget" ? "e.g. Cricket" : "e.g. Electricity"} />
      <div className="form-grid">
        <PaymentMethodField plan={plan} form={form} label={monthlyOnly && isBudget ? "Mainly paid with" : "Pay with"} choose={v.type === "monthly"} />
        {v.type === "monthly" && <MoneyField form={form} label={v.budget === "budget" ? "Budget each month" : "Amount each month"} />}
        {v.type === "monthly" && <MonthField form={form} label="Starts in" choices={choices} />}
        {v.type === "monthly" && v.budget !== "budget" && <CountField form={form} name="day" label="Due day" placeholder="optional" hint="Day of the month it's due." />}
        {v.type === "maybe" && <MoneyField form={form} label="Amount" />}
        {v.type === "maybe" && <MonthField form={form} label="Month" choices={choices} hint={statementHint(plan, decodeVia(v.via), v.month)} />}
        {v.type === "maybe" && <DateField form={form} label="When" min={minDate} />}
        {v.type === "monthly" && <PaidHowField form={form} />}
      </div>
      {v.type === "monthly" && v.budget === "budget" && v.via !== CHOOSE && <AlsoPaidWithField plan={plan} form={form} primary={v.via} />}
      {v.type === "installment" && <InstallmentFields form={form} plan={plan} />}
    </FormModal>
  );
}
