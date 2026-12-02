import React from "react";
import { Field, FormModal, Select } from "../../components/ui";
import { useForm } from "../../hooks/useForm";
import { dayMonthLabel, defaultDateFor, fmt, isDateISO, isMonthKey, lines, mLabel, numOr } from "../../domain";
import { validateAmount, validateDate, validateMonth } from "../../lib/validation";
import { DateField, MoneyField, MonthField, dateRule, minDateFor, monthChoices } from "../editors/fields";

/* Modals behind the Month page's Actions menu. */

/** Month `mk`'s salaries. Each carries its `month`. */
const salariesIn = (plan, mk) => (isMonthKey(mk) ? lines(plan, mk).filter((l) => l.origin === "salary").map((l) => ({ ...l, month: mk })) : []);

/**
 * Record what a salary actually paid in a month (for ones that vary, or a one-off difference).
 * It's recorded in the month picked, whatever the day it came: a salary paid early is still its own month's.
 * onSave({monthKey, line, payment: {actual, date}})
 */
export function IncomeReceivedModal({ plan, monthKey, onSave, onClose }) {
  const minDate = minDateFor(plan);
  const form = useForm(
    { month: monthKey, line: "", amount: "", date: defaultDateFor(monthKey) },
    (v) => ({
      line: salariesIn(plan, v.month).some((l) => l.key === v.line) ? "" : "Choose which salary.",
      amount: validateAmount(v.amount, { label: "Amount received" }),
      month: validateMonth(v.month),
      date: validateDate(v.date, dateRule(plan)),
    }),
  );
  const v = form.values;
  const options = salariesIn(plan, v.month);
  const pick = (key) => {
    const l = options.find((x) => x.key === key);
    form.setValues((vals) => ({ ...vals, line: l ? key : "", amount: l ? String(l.actual ?? l.plan) : vals.amount }));
  };
  const save = form.guard((vals) => {
    const line = salariesIn(plan, vals.month).find((l) => l.key === vals.line);
    return onSave({ monthKey: vals.month, line, payment: { actual: numOr(vals.amount), date: vals.date } });
  });
  return (
    <FormModal title="Record income received"
      description={isDateISO(v.date) && isMonthKey(v.month) ? `Received ${dayMonthLabel(v.date)} · recorded in ${mLabel(v.month)}. Other months keep their estimate.` : "Pick a month and a date."}
      submitLabel="Record income" onSubmit={save} onClose={onClose}>
      <div className="form-grid">
        <Field label="Which salary" error={form.errors.line}
          hint={options.length ? undefined : "No salaries that month — add one in Setup, or pick another month."}>
          <Select value={v.line} onChange={(e) => pick(e.target.value)} autoFocus>
            <option value="">Choose a salary…</option>
            {options.map((l) => (
              <option key={l.key} value={l.key}>
                {l.label} → {(plan.banks.find((b) => b.id === l.id) || {}).name || "—"} · {l.variable && !l.done ? "≈ " : ""}{fmt(l.actual ?? l.plan)}{l.done ? " · received" : ""}
              </option>
            ))}
          </Select>
        </Field>
        <MonthField form={form} label="For month" choices={monthChoices(plan, { around: monthKey, keep: v.month })} />
        <MoneyField form={form} label="Amount received" />
        <DateField form={form} label="Received on" min={minDate} />
      </div>
    </FormModal>
  );
}

/**
 * Choose an item to change, then hand it to the editor (which asks which months it applies to).
 * onPick(item)
 */
export function PickItemModal({ title, items, describe, onPick, onClose }) {
  const form = useForm({ id: "" }, (v) => ({ id: v.id ? "" : "Choose one." }));
  const save = form.guard((v) => onPick(items.find((x) => x.id === v.id)));
  return (
    <FormModal title={title} description="Next you'll edit it, then choose which months the change applies to."
      submitLabel="Continue" onSubmit={save} onClose={onClose}>
      <Field label="Item" error={form.errors.id} hint={items.length ? undefined : "Nothing here yet — add one in Setup."}>
        <Select value={form.values.id} onChange={form.set("id")} autoFocus>
          <option value="">Choose…</option>
          {items.map((x) => <option key={x.id} value={x.id}>{x.name}{describe ? " · " + describe(x) : ""}</option>)}
        </Select>
      </Field>
    </FormModal>
  );
}
