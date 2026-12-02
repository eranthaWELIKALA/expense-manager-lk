import React from "react";
import { FormModal } from "../../components/ui";
import { useForm } from "../../hooks/useForm";
import { cardBills, dayMonthLabel, fmt, mLabel, parseAmount, prevM, statementName } from "../../domain";
import { validateAmount } from "../../lib/validation";
import { MoneyField, TextField } from "../editors/fields";

const cents = (v) => Math.round(v * 100) / 100;

/** A card's bill in month `mk` (see cardBills), also when no statement falls due and nothing is set. */
export function billFor(plan, mk, cardId) {
  const found = cardBills(plan, mk).find((b) => b.o.id === cardId);
  if (found) return found;
  const o = (plan.cards || []).find((c) => c.id === cardId) || { id: cardId, name: "Card" };
  return { key: "card:" + cardId, o, cycle: null, statement: null, due: null, planned: 0, set: null, amount: 0, known: false, unpaidBefore: 0 };
}

/** Where the plan's figure for a bill comes from, in words. */
export const plannedHint = (b) => (!b.cycle ? "No statement falls due this month."
  : b.known ? `The plan works out ${fmt(b.planned)} from what's on the card in ${mLabel(b.cycle)}.`
    : `${mLabel(b.cycle)} isn't in the plan, so it can't work this out — enter it from the statement.`);

/** What the statement's month, pay-by date and paying bank make of a bill, in words. */
export function billWhere(plan, b) {
  const bank = b.o.bank && (plan.banks.find((x) => x.id === b.o.bank) || {}).name;
  return [b.cycle ? statementName(b.cycle) : null, b.due ? "pay by " + dayMonthLabel(b.due) : null, bank ? "from " + bank : "on the card"]
    .filter(Boolean).join(" · ");
}

/**
 * What to save for a bill from what was typed: {amount?, note?}, or null to go back to the plan's
 * figure. An amount the same as the plan's figure isn't kept unless one was set before, so the bill
 * keeps following the card's charges.
 */
export function billFrom(b, amountRaw, noteRaw) {
  const amount = parseAmount(amountRaw);
  const note = String(noteRaw ?? "").trim();
  const out = {};
  if (amount !== null && ((b.set && b.set.amount !== undefined) || !b.known || Math.abs(amount - b.planned) >= 0.005)) out.amount = cents(amount);
  if (note) out.note = note;
  return Object.keys(out).length ? out : null;
}

/**
 * Set a card's bill in month `monthKey` from its statement: what it says to pay — interest, fees,
 * charges from before the plan started, or what was left unpaid — and a note to say why.
 * onSave(cardId, {amount?, note?} | null)
 */
export function CardBillDialog({ plan, monthKey, cardId, onSave, onClose }) {
  const b = billFor(plan, monthKey, cardId);
  const form = useForm(
    { amount: b.amount > 0.005 ? String(b.amount) : "", note: (b.set && b.set.note) || "" },
    (v) => ({ amount: validateAmount(v.amount, { required: false, label: "Amount to pay" }), note: v.note.length > 120 ? "Keep the note under 120 characters." : "" }),
  );
  const v = form.values;
  const typed = parseAmount(v.amount);
  const toPay = typed === null ? b.planned : typed;
  const prev = mLabel(prevM(monthKey));
  const addUnpaid = () => {
    form.set("amount", String(cents(toPay + b.unpaidBefore)));
    if (!v.note.trim()) form.set("note", `incl. ${fmt(b.unpaidBefore)} left unpaid from ${prev}`);
  };
  const save = form.guard((x) => onSave(cardId, billFrom(b, x.amount, x.note)));

  return (
    <FormModal
      title={`${b.o.name} · bill in ${mLabel(monthKey)}`}
      description={`${billWhere(plan, b)}. If the statement says something different from the plan, enter what it says to pay, and a note to say why.`}
      submitLabel="Save bill"
      onSubmit={save}
      onClose={onClose}
      onDelete={b.set ? () => onSave(cardId, null) : undefined}
      deleteLabel="Use the plan's figure"
    >
      <div className="form-grid">
        <MoneyField form={form} label="Amount to pay" hint={plannedHint(b)} />
        {b.unpaidBefore > 0.005 && (
          <p className="field-hint" style={{ margin: "-4px 0 0" }}>
            {prev}'s bill still has {fmt(b.unpaidBefore)} unpaid · <button type="button" className="linkish" onClick={addUnpaid}>add it to this bill</button>
          </p>
        )}
        <TextField form={form} name="note" label="Note" placeholder="optional — e.g. includes interest and a late fee" />
        <p className="mut" style={{ margin: 0, fontSize: 12.5 }}>
          To pay in {mLabel(monthKey)}: <b className="n">{fmt(Math.max(0, toPay))}</b>
          {b.set && b.set.amount !== undefined && Math.abs(toPay - b.planned) >= 0.005 && b.known ? ` (the plan's figure is ${fmt(b.planned)})` : ""}
        </p>
      </div>
    </FormModal>
  );
}
