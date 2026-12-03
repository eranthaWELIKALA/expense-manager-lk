import React from "react";
import { Link, useLocation } from "react-router-dom";
import { AccountLogos, Badge, Button, cx } from "../../components/ui";
import { dayMonthLabel, fmt, mLabel } from "../../domain";
import { viaLogo } from "../../lib/banks";
import { accountName, cardAnchor } from "./BudgetCard";

const orList = (names) => (names.length <= 1 ? names.join("") : names.slice(0, -1).join(", ") + " or " + names[names.length - 1]);
/** The accounts a bill was paid with, or else the one it's set to (none when it's paid however you choose). */
const accountsOf = (s) => (s.payments.length ? s.byAccount.filter((a) => a.amount > 0.005).map((a) => a.via) : s.via);

/** Where a bill stands: paid (and when), part paid, late, or still to pay (by when). */
export function billStatus(s) {
  if (s.closed) {
    const last = s.payments[s.payments.length - 1];
    return { tone: "jade", text: "Paid" + (last && last.date ? " " + dayMonthLabel(last.date) : "") };
  }
  if (s.spent > 0.005) return { tone: "brass", text: `${fmt(s.spent)} paid` };
  if (s.late) return { tone: "flag", text: "Was due " + dayMonthLabel(s.due) };
  return { tone: "grey", text: s.due ? "Due " + dayMonthLabel(s.due) : "To pay" };
}

/** The account(s) a bill is paid from: those it was paid with, or the one it's set to. */
function billFrom(plan, s) {
  const names = accountsOf(s).map((v) => accountName(plan, v));
  if (s.payments.length) return "Paid with " + orList(names);
  return names.length ? "From " + names[0] : "Paid however you choose";
}

/**
 * The month's bills — monthly items paid at once — each with what it costs, where it's paid from,
 * and whether it's paid. `bills` are budgetView's. A bill paid in parts links to its payments
 * (listed under Paid in parts). onPay(s)? opens the payment dialog, onUnpay(s)? takes back a tick.
 */
export function BillList({ plan, bills, onPay, onUnpay }) {
  const { search } = useLocation();
  return (
    <ul className={cx("bills", !(onPay || onUnpay) && "ro")} aria-label={`Bills in ${mLabel(bills[0].month)}`}>
      {bills.map((s) => {
        const st = billStatus(s);
        const ticked = s.closed && !s.line.portions; // ticked off as one amount, not paid in parts
        const logos = accountsOf(s).map((v) => ({ ...viaLogo(plan, v), name: accountName(plan, v) }));
        const differs = Math.abs(s.spent - s.plan) > 0.005;
        return (
          <li key={s.key} className={cx("bill", s.closed && "done")}>
            <AccountLogos logos={logos.length ? logos : [{ ...viaLogo(plan, null), name: s.label }]} />
            <div className="bill-t">
              <b>{s.label}</b>
              <small>
                {billFrom(plan, s)}
                {s.line.portions && (
                  <> · <Link to={{ search, hash: "#" + cardAnchor(s.key) }}>{s.payments.length === 1 ? "1 payment" : s.payments.length + " payments"}</Link></>
                )}
              </small>
            </div>
            <div className="bill-amt">
              <b className="n">{fmt(s.closed ? s.spent : s.plan)}</b>
              {s.closed && differs && <small>planned {fmt(s.plan)}</small>}
              {!s.closed && s.spent > 0.005 && <small>{fmt(s.left)} left</small>}
            </div>
            <div className="bill-st"><Badge tone={st.tone}>{st.text}</Badge></div>
            {(onPay || onUnpay) && (
              <div className="bill-a">
                {!s.closed && onPay && <Button size="sm" onClick={() => onPay(s)} aria-label={`${s.payments.length ? "Add a payment to" : "Mark paid:"} ${s.label}`}>{s.payments.length ? "Add payment" : "Mark paid"}</Button>}
                {ticked && onUnpay && <Button size="sm" variant="ghost" onClick={() => onUnpay(s)} aria-label={`Mark ${s.label} unpaid`}>Mark unpaid</Button>}
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
