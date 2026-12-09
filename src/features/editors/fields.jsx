import React, { useId } from "react";
import { Field, MoneyInput, Select, TextInput } from "../../components/ui";
import {
  HOLDER_MAX, INSTALLMENT_TYPES, MONTH_NAMES, currentMonthKey, holderNames, dayMonthLabel, firstMonth, fmt, instType, isMonthKey, mDiff, mLabel, mShort, mkey, monthsBetween,
  nextM, numOr, pm, prevM, statementName, stmtDay, todayISO,
} from "../../domain";
import { BANKS, NETWORKS, NO_LOGO, bankInfo, guessBank, guessNetwork, networkInfo } from "../../lib/banks";

/* Form fields shared by every add/edit modal. Values are strings while editing. */

export function NameField({ form, label = "Name", placeholder, autoFocus = true }) {
  return (
    <Field label={label} error={form.errors.name}>
      <TextInput value={form.values.name} onChange={form.set("name")} maxLength={80} placeholder={placeholder} autoFocus={autoFocus} />
    </Field>
  );
}

export function TextField({ form, name, label, placeholder, hint }) {
  return (
    <Field label={label} hint={hint} error={form.errors[name]}>
      <TextInput value={form.values[name] ?? ""} onChange={form.set(name)} maxLength={120} placeholder={placeholder} />
    </Field>
  );
}

/**
 * Whose account it is (a bank, cash pot or card): any name, offering those already used so each person
 * is spelled the same way. `inherited`: who holds it when it's left empty (the bank behind it's holder).
 */
export function HolderField({ plan, form, name = "holder", inherited, hint }) {
  const listId = useId();
  const names = holderNames(plan);
  return (
    <>
      <Field label="Account holder" hint={hint} error={form.errors[name]}>
        <TextInput value={form.values[name] ?? ""} onChange={form.set(name)} maxLength={HOLDER_MAX} autoComplete="off"
          list={names.length ? listId : undefined} placeholder={inherited || "optional"} />
      </Field>
      {names.length > 0 && <datalist id={listId}>{names.map((n) => <option key={n} value={n} />)}</datalist>}
    </>
  );
}

export function MoneyField({ form, name = "amount", label = "Amount", hint, className, onChange }) {
  return (
    <Field label={label} hint={hint} error={form.errors[name]} className={className}>
      <MoneyInput value={form.values[name] ?? ""} onChange={onChange || ((v) => form.set(name, v))} placeholder="0.00" />
    </Field>
  );
}

/** A whole number that isn't money — a day of the month, a count of months. */
export function CountField({ form, name, label, hint, placeholder = "", className, onChange }) {
  const set = onChange || ((v) => form.set(name, v));
  return (
    <Field label={label} hint={hint} error={form.errors[name]} className={className}>
      <TextInput className="n" inputMode="numeric" value={form.values[name] ?? ""} placeholder={placeholder}
        onChange={(e) => set(e.target.value.replace(/[^\d]/g, ""))} />
    </Field>
  );
}

/** Furthest ahead an expense can be scheduled. */
export const maxDate = () => { const d = new Date(); d.setFullYear(d.getFullYear() + 5); return todayISO(d); };

/**
 * Earliest date a payment can have: the 1st of the month before the plan's first month. The date
 * doesn't decide the month (that's picked), so spending just before the plan started can still be
 * in its first month.
 */
export const minDateFor = (plan) => prevM(firstMonth(plan)) + "-01";

/** The date rule for a payment, transfer or income: from minDateFor up to five years ahead. */
export const dateRule = (plan) => {
  const min = minDateFor(plan);
  return { min, max: maxDate(), minLabel: dayMonthLabel(min) + " " + min.slice(0, 4) };
};

/**
 * Months something can be recorded in: the plan's first month (or `from`) through a year past the
 * latest of its last month, `around` and this month. `keep` is always among them.
 */
export function monthChoices(plan, { around, from = firstMonth(plan), keep } = {}) {
  const ends = [Object.keys(plan.months).sort().at(-1), around, currentMonthKey()].filter(isMonthKey).sort();
  let to = ends[ends.length - 1];
  for (let i = 0; i < 12; i++) to = nextM(to);
  const list = monthsBetween(from, to);
  if (isMonthKey(keep) && !list.includes(keep)) return [...list, keep].sort();
  return list;
}

/** For something on a card with statements: the statement month `mk` puts it on. */
export function statementHint(plan, via, mk) {
  const card = via && via.kind === "card" && isMonthKey(mk) && plan.cards.find((c) => c.id === via.id);
  return stmtDay(card) ? `Goes on the card's ${statementName(mk)}.` : undefined;
}

/**
 * Which month something is in: picked from a list, never worked out from a date. Value "YYYY-MM".
 * `none` adds a first choice with the value "" (e.g. "Every month" for an item with no start).
 */
export function MonthField({ form, name = "month", label = "Month", hint, choices, none }) {
  const now = currentMonthKey();
  return (
    <Field label={label} hint={hint} error={form.errors[name]}>
      <Select value={form.values[name] ?? ""} onChange={form.set(name)}>
        {none && <option value="">{none}</option>}
        {choices.map((k) => <option key={k} value={k}>{mLabel(k)}{k === now ? " (this month)" : ""}</option>)}
      </Select>
    </Field>
  );
}

/** A month far from now, as a month and a year (an installment that started years ago). Value "YYYY-MM". */
export function MonthYearField({ form, name = "month", label, hint, years = 30 }) {
  const value = form.values[name];
  const { y, m } = isMonthKey(value) ? pm(value) : pm(currentMonthKey());
  const thisYear = pm(currentMonthKey()).y;
  const from = Math.min(y, thisYear - years), to = Math.max(y, thisYear + 5);
  const yearList = Array.from({ length: to - from + 1 }, (_, i) => to - i); // newest first
  const error = form.errors[name];
  return (
    <fieldset className={"mfield" + (error ? " has-err" : "")}>
      <legend>{label}</legend>
      <div className="mfield-r">
        <Select aria-label={label + ": month"} value={String(m)} onChange={(e) => form.set(name, mkey(y, +e.target.value))}>
          {MONTH_NAMES.map((n, i) => <option key={n} value={String(i + 1)}>{n}</option>)}
        </Select>
        <Select aria-label={label + ": year"} value={String(y)} onChange={(e) => form.set(name, mkey(+e.target.value, m))}>
          {yearList.map((n) => <option key={n} value={String(n)}>{n}</option>)}
        </Select>
      </div>
      {error ? <p className="field-err">{error}</p> : hint ? <p className="field-hint">{hint}</p> : null}
    </fieldset>
  );
}

export function DateField({ form, name = "date", label = "Date", hint, min, max = maxDate() }) {
  return (
    <Field label={label} hint={hint} error={form.errors[name]}>
      <TextInput type="date" value={form.values[name] ?? ""} onChange={form.set(name)} min={min} max={max} />
    </Field>
  );
}

export function BankField({ plan, form, name, label, allowNone = false, noneLabel = "None", hint }) {
  return (
    <Field label={label} hint={hint} error={form.errors[name]}>
      <Select value={form.values[name] || ""} onChange={form.set(name)}>
        {(allowNone || !form.values[name]) && <option value="">{allowNone ? noneLabel : "Choose a bank…"}</option>}
        {plan.banks.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
      </Select>
    </Field>
  );
}

/** Several banks as toggle chips, in the order they're picked (the first is the main one). Value: a list of bank ids. */
export function BanksField({ plan, form, name, label, hint }) {
  const chosen = (form.values[name] || []).filter((id) => plan.banks.some((b) => b.id === id));
  const toggle = (id) => form.set(name, chosen.includes(id) ? chosen.filter((x) => x !== id) : [...chosen, id]);
  const err = form.errors[name];
  return (
    <fieldset className="field vchips-f">
      <legend>{label}</legend>
      <div className="vchips">
        {plan.banks.map((b) => {
          const on = chosen.includes(b.id);
          return (
            <button key={b.id} type="button" className={"vchip" + (on ? " on" : "")} aria-pressed={on} onClick={() => toggle(b.id)}>
              {on && chosen.length > 1 && chosen[0] === b.id && <span className="vchip-k">first</span>}{b.name}
            </button>
          );
        })}
      </div>
      {err ? <p className="field-err" role="alert">{err}</p> : hint && <p className="field-hint">{hint}</p>}
    </fieldset>
  );
}

/**
 * Which bank (or card network) an account's logo shows. "" matches it from the
 * account name; "none" shows initials. Choices come from lib/banks.
 */
export function LogoField({ form, name, label, networks = false }) {
  const list = networks ? NETWORKS : BANKS;
  const guessed = networks ? guessNetwork(form.values.name) : guessBank(form.values.name);
  const auto = guessed ? "Match name (" + (networks ? networkInfo(guessed) : bankInfo(guessed)).name + ")" : "Match name";
  return (
    <Field label={label} error={form.errors[name]}>
      <Select value={form.values[name] || ""} onChange={form.set(name)}>
        <option value="">{auto}</option>
        {list.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
        <option value={NO_LOGO}>{networks ? "None" : "Other (no logo)"}</option>
      </Select>
    </Field>
  );
}

/**
 * Payment method: straight from a bank, from a cash pot, or on a card. Value is "kind|id".
 * `preferred` ("kind|id" list): accounts offered first, in their own group (a budget's accounts).
 */
/** "Pay with" left open on a monthly expense: you choose how each time you pay it. */
export const CHOOSE = "any";
export const CHOOSE_HINT = "It isn't taken from any account until you pay it. Then you pick how — the ones you used recently come first.";

/** Check a "Pay with" choice; `canChoose`: "Choose when paying" is allowed here. */
export const validateVia = (v, canChoose = false) => (!v ? "Choose how it's paid."
  : v === CHOOSE && !canChoose ? "Choose an account — only monthly expenses can be paid however you choose." : "");

/** The method a form's "Pay with" holds, or null for "Choose when paying". */
export const viaOrChoose = (s) => (s === CHOOSE ? null : decodeVia(s));

/**
 * Pick a bank, cash pot or card. `preferred` (encoded) come first under `preferredLabel`.
 * `choose` adds "Choose when paying" (CHOOSE) — for monthly expenses paid however you like.
 */
export function PaymentMethodField({ plan, form, name = "via", label = "Pay with", preferred, preferredLabel = "Usually", hint, choose = false }) {
  const empty = plan.banks.length + plan.wallets.length + plan.cards.length === 0;
  const groups = [
    { label: "Direct from bank", kind: "bank", items: plan.banks },
    { label: "Cash", kind: "cash", items: plan.wallets },
    { label: "Card", kind: "card", items: plan.cards },
  ];
  const all = groups.flatMap((g) => g.items.map((x) => ({ value: g.kind + "|" + x.id, name: x.name, kind: g.label })));
  const first = (preferred || []).map((v) => all.find((a) => a.value === v)).filter(Boolean);
  const isFirst = (v) => first.some((a) => a.value === v);
  return (
    <Field label={label} error={form.errors[name]} hint={empty ? "Add a bank, cash pot or card in Setup first." : form.values[name] === CHOOSE ? CHOOSE_HINT : hint}>
      <Select value={form.values[name] || ""} onChange={form.set(name)}>
        {!form.values[name] && <option value="">Choose how it's paid…</option>}
        {(choose || form.values[name] === CHOOSE) && <option value={CHOOSE}>Choose when paying</option>}
        {first.length > 0 && <optgroup label={preferredLabel}>{first.map((a) => <option key={a.value} value={a.value}>{a.name} ({a.kind === "Direct from bank" ? "bank" : a.kind.toLowerCase()})</option>)}</optgroup>}
        {groups.map((g) => {
          const items = g.items.filter((x) => !isFirst(g.kind + "|" + x.id));
          return items.length > 0 && <optgroup key={g.kind} label={g.label}>{items.map((x) => <option key={x.id} value={g.kind + "|" + x.id}>{x.name}</option>)}</optgroup>;
        })}
      </Select>
    </Field>
  );
}

export const encodeVia = (via) => (via && via.kind && via.id ? via.kind + "|" + via.id : "");
export const decodeVia = (s) => { const [kind, id] = String(s).split("|"); return { kind, id }; };

/** A sensible default payment method: first card, else first bank, else first cash pot. */
export const defaultVia = (plan) => {
  if (plan.cards[0]) return "card|" + plan.cards[0].id;
  if (plan.banks[0]) return "bank|" + plan.banks[0].id;
  if (plan.wallets[0]) return "cash|" + plan.wallets[0].id;
  return "";
};

/**
 * A budget's other accounts — it can be paid from more than one (electricity in cash or on a card, say).
 * Value: a list of "kind|id". What's left of the budget stays set aside in `primary` (the "Pay with" choice).
 */
export function AlsoPaidWithField({ plan, form, name = "also", primary }) {
  const chosen = (form.values[name] || []).filter((v) => v !== primary);
  const all = [
    ...plan.banks.map((b) => ({ value: "bank|" + b.id, name: b.name, kind: "Bank" })),
    ...plan.wallets.map((w) => ({ value: "cash|" + w.id, name: w.name, kind: "Cash" })),
    ...plan.cards.map((c) => ({ value: "card|" + c.id, name: c.name, kind: "Card" })),
  ].filter((a) => a.value !== primary);
  if (!all.length) return null;
  const p = primary ? decodeVia(primary) : null;
  const primaryName = p && ((p.kind === "card" ? plan.cards : p.kind === "cash" ? plan.wallets : plan.banks).find((x) => x.id === p.id) || {}).name;
  const toggle = (v) => form.set(name, chosen.includes(v) ? chosen.filter((x) => x !== v) : [...chosen, v]);
  return (
    <fieldset className="field vchips-f">
      <legend>Also paid with <span className="mut">· optional</span></legend>
      <div className="vchips">
        {all.map((a) => {
          const on = chosen.includes(a.value);
          return (
            <button key={a.value} type="button" className={"vchip" + (on ? " on" : "")} aria-pressed={on} onClick={() => toggle(a.value)}>
              <span className="vchip-k">{a.kind}</span>{a.name}
            </button>
          );
        })}
      </div>
      <p className="field-hint">
        {chosen.length
          ? `Record each payment with the account you used. Until it's spent, the rest stays set aside in ${primaryName || "the account above"}.`
          : "Pick any others you sometimes pay it with, so they're offered first when you record a payment."}
      </p>
    </fieldset>
  );
}

/** A form's "kind|id" list as accounts (for a budget's `also`), without `primary`. */
export const decodeAlso = (list, primary) => [...new Set(list || [])].filter((v) => v && v !== primary).map(decodeVia);

/** One payment (a bill) or several (a budget like groceries or sport, total varies). Value "one" | "budget". */
export function PaidHowField({ form, name = "budget" }) {
  const budget = form.values[name] === "budget";
  return (
    <Field label="How it's paid" hint={budget
      ? "The amount is a budget. Record each payment as it happens — the month's total can be under or over."
      : "One payment a month (it can still be paid in parts)."}>
      <Select value={form.values[name] || "one"} onChange={form.set(name)}>
        <option value="one">One payment (a bill)</option>
        <option value="budget">Several payments (a budget)</option>
      </Select>
    </Field>
  );
}

/**
 * How an installment that started before the plan's first month will show:
 * the payments before it count as already paid, and it carries on from there.
 */
function startedBefore(v, planStart) {
  if (!planStart || !isMonthKey(v.month)) return null;
  const before = mDiff(v.month, planStart); // months already paid before the plan starts
  if (before <= 0) return null;
  const total = numOr(v.total), first = mShort(planStart), from = mLabel(planStart);
  if (v.mode === "term") {
    const months = Math.round(numOr(v.months));
    if (!(months >= 1)) return null;
    if (before >= months) return `Started before this plan (${from}) and fully paid by then, so it won't show in any month.`;
    return `Started before this plan (${from}): ${before} payment${before === 1 ? "" : "s"} already made, so ${first} is payment ${before + 1} of ${months}.`;
  }
  const monthly = numOr(v.monthly);
  if (!(monthly > 0) || !(total > 0)) return null;
  const paid = Math.min(total, numOr(v.prepaid) + before * monthly);
  if (paid >= total - 0.005) return `Started before this plan (${from}) and fully paid by then, so it won't show in any month.`;
  return `Started before this plan (${from}): ${fmt(paid)} already paid, ${fmt(total - paid)} left from ${first}.`;
}

/**
 * Installment / loan / lease terms: type, then fixed number of months, or a monthly amount until the total is paid.
 * The first payment can be before the plan's first month — earlier months are skipped.
 */
export function InstallmentFields({ form, plan }) {
  const v = form.values;
  const planStart = firstMonth(plan);
  const from = isMonthKey(v.month) ? v.month : null; // the month of its first payment
  const total = numOr(v.total), prepaid = numOr(v.prepaid);
  const preview = v.mode === "term"
    ? numOr(v.months) >= 1 && total > 0 && `${fmt(total / Math.round(numOr(v.months)))} a month for ${Math.round(numOr(v.months))} months`
    : numOr(v.monthly) > 0 && total > prepaid && `${fmt(numOr(v.monthly))} a month for about ${Math.ceil((total - prepaid) / numOr(v.monthly))} months`;
  const type = instType(v.itype);

  /* Fixed number of months: type the total or what you pay each month — the other follows.
     `lead` remembers which one you typed, so changing the months keeps that one. */
  const money = (x) => (isFinite(x) && x > 0 ? (Math.round(x * 100) / 100).toFixed(2) : "");
  const termOf = (vals) => Math.round(numOr(vals.months));
  const follow = (vals) => {
    const n = termOf(vals);
    if (!(n >= 1)) return vals;
    return vals.lead === "monthly"
      ? { ...vals, total: numOr(vals.monthly) > 0 ? money(numOr(vals.monthly) * n) : vals.total }
      : { ...vals, monthly: numOr(vals.total) > 0 ? money(numOr(vals.total) / n) : vals.monthly };
  };
  const setTerm = (field) => (val) => form.setValues((vals) => {
    const next = { ...vals, [field]: val };
    if (vals.mode !== "term") return next;
    if (field !== "months") next.lead = field;
    return follow(next);
  });
  return (
    <>
      <div className="form-grid">
        <Field label="Type" hint={type.value === "installment" ? "Something bought and paid off monthly." : "Use the monthly rental and what you repay in total, interest included."}>
          <Select value={type.value} onChange={form.set("itype")}>
            {INSTALLMENT_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
          </Select>
        </Field>
        <Field label="Runs">
          <Select value={v.mode} onChange={form.set("mode")}>
            <option value="term">Fixed number of months</option>
            <option value="open">Fixed amount until paid</option>
          </Select>
        </Field>
        <MoneyField form={form} name="total" label={type.total} onChange={setTerm("total")}
          hint={v.mode === "term" && v.lead === "monthly" ? "Worked out from the monthly amount." : undefined} />
        {v.mode === "term" && <CountField form={form} name="months" label="Months" onChange={setTerm("months")} />}
        <MoneyField form={form} name="monthly" label="Pay each month" onChange={setTerm("monthly")}
          hint={v.mode === "term" ? (v.lead === "monthly" ? undefined : "Or type it here — the total follows.") : undefined} />
        {v.mode === "open" && <MoneyField form={form} name="prepaid" label="Already paid" hint="Down payment, if any" />}
        <MonthYearField form={form} label="First payment" hint="Can be before this plan started." />
        <CountField form={form} name="day" label="Due day" placeholder="optional"
          hint={v.auto === "auto" ? "Day of the month it's deducted." : "Day of the month it's due."} />
        <Field label="Each month" hint={v.auto === "auto" ? "Marked paid on its due day. Untick it if a deduction fails." : "Tick it off in the month when you pay."}>
          <Select value={v.auto || "manual"} onChange={form.set("auto")}>
            <option value="manual">I pay it myself</option>
            <option value="auto">Deducted automatically</option>
          </Select>
        </Field>
      </div>
      {preview && <div className="preview">≈ <b>{preview}</b>{from ? ", from " + mLabel(from) : ""}.</div>}
      {startedBefore(v, planStart) && <div className="preview">{startedBefore(v, planStart)}</div>}
    </>
  );
}
