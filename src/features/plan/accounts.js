import { N, fmt, holderOf, todayISO, walletBanks } from "../../domain";
import { accountLogo } from "../../lib/banks";

/**
 * The gap between what the month before handed across and what the account really started with,
 * as the account's first line (already settled). Its key is "adj:<kind>:<id>"; removing it goes back
 * to what was handed across. `counted`: the start was counted (else it's an older correction).
 */
function correctionRow(kind, L, counted) {
  const diff = L.opening - L.carried;
  if (Math.abs(diff) < 0.005) return [];
  const amt = Math.abs(diff);
  return [{
    key: "adj:" + kind + ":" + L.o.id, origin: "adjust", label: "Balance correction",
    tag: counted ? (kind === "cash" ? "counted " : "bank showed ") + fmt(L.opening) : "start of month",
    kind, id: L.o.id, flow: diff > 0 ? "in" : "out", plan: amt, actual: amt, done: true, locked: true,
    amt, bal: L.opening, actualBal: L.opening,
  }];
}

/**
 * Lines still waiting for a tick. Part payments are already paid, and the receiving side
 * of a withdrawal ("wi:") or a move between banks ("tm:") is ticked at its source.
 * (Installments and card bills are locked — their amount is set elsewhere — but still need ticking.)
 * What-ifs aren't real yet, so they don't wait for a tick either.
 */
export const isOpen = (l) => !l.done && !l.maybe && l.origin !== "part" && !/^(wi|tm):/.test(l.key);

/**
 * To do in a month: the card bills still to pay, whether a bank pays them or not (sooner first), and
 * the open lines (`openRows`: [{line, account}]) besides the banks' card bill lines, which those bills
 * stand for. `accounts`: from monthAccounts. Returns {bills (card accounts), billsLeft, rows, count}.
 */
export function todoOf(accounts, openRows) {
  const bills = accounts.cards.filter((c) => c.bill && c.bill.left > 0.005)
    .sort((a, b) => (a.bill.date || "9999").localeCompare(b.bill.date || "9999"));
  const rows = openRows.filter((r) => r.line.origin !== "bill");
  return { bills, billsLeft: bills.reduce((s, c) => s + c.bill.left, 0), rows, count: rows.length + bills.length };
}

/**
 * Every bank, cash pot and card in a computed month, as one list for the month view.
 * key is "bank:<id>" | "cash:<id>" | "card:<id>"; holder is whose it is ("" when nobody's named). A bank's or cash pot's `opening` is what the month
 * before handed across, `start` what it really started with; a correction line bridges the two.
 */
export function monthAccounts(plan, month, mk) {
  const bankName = (id) => (plan.banks.find((b) => b.id === id) || {}).name;
  const counted = (mk && plan.months[mk] && plan.months[mk].opening) || {};
  const ledger = (kind) => (L) => {
    const key = kind + ":" + L.o.id;
    const rows = [...correctionRow(kind, L, key in counted), ...L.rows];
    const sum = (flow) => rows.filter((r) => r.flow === flow).reduce((s, r) => s + r.amt, 0);
    return {
      key, kind, o: L.o, name: L.o.name, rows,
      logo: accountLogo(plan, kind, L.o), holder: holderOf(plan, kind, L.o),
      note: kind === "cash" ? "Taken out of " + (walletBanks(plan, L.o).map(bankName).join(", ") || "—") : L.o.note || "",
      opening: L.carried, start: L.opening, closing: L.closing, actual: L.actual, inSum: sum("in"), outSum: sum("out"),
      balance: L.closing, short: L.closing < -0.005, open: rows.filter(isOpen).length,
    };
  };
  return {
    banks: month.banks.map(ledger("bank")),
    wallets: month.wallets.map(ledger("cash")),
    cards: month.cards.map((C) => ({
      key: "card:" + C.o.id, kind: "card", o: C.o, name: C.o.name, rows: C.rows,
      logo: accountLogo(plan, "card", C.o), holder: holderOf(plan, "card", C.o),
      note: C.o.note || "", bankName: bankName(C.o.bank),
      plan: C.plan, charged: C.charged, paid: C.paid, due: C.due, bill: C.bill, next: C.next,
      balance: C.balance, owed: C.owed, instAhead: C.instAhead, limit: N(C.o.limit) > 0 ? N(C.o.limit) : null, available: C.available, overLimit: C.available !== null && C.available < -0.005,
      late: !!(C.bill && C.bill.left > 0.005 && C.bill.date && C.bill.date < todayISO()), over: C.actual > C.plan + 0.005 && C.actual > 0,
      short: false, open: C.rows.filter(isOpen).length,
    })),
  };
}
