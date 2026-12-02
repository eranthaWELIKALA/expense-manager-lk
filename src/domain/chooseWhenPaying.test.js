import { describe, expect, it } from "vitest";
import {
  applyItemChange, blankMonth, budgetView, canApplyToOneMonth, computeMonth, lines, markPaid, recentVias, recordPayment,
} from "./index";

const NOV = "2026-11", DEC = "2026-12";
const BANK = { kind: "bank", id: "b1" }, CASH = { kind: "cash", id: "w1" }, CARD = { kind: "card", id: "c1" };

/* Fuel: 8,000 a month, paid however it's paid that month. */
const plan = () => ({
  v: 6, active: DEC, start: NOV,
  banks: [{ id: "b1", name: "Main", opening: 50000 }],
  incomes: [], installments: [],
  wallets: [{ id: "w1", name: "Cash", from: "b1", amount: 0 }],
  cards: [{ id: "c1", name: "Visa", bank: "b1" }],
  templates: [{ id: "t1", name: "Fuel", amount: 8000, flow: "out", active: true }],
  months: { [NOV]: blankMonth(), [DEC]: blankMonth() },
});
const fuel = (d, mk) => lines(d, mk).find((l) => l.key === "t:t1");
const main = (d, mk) => computeMonth(d, mk).banks[0];

describe("a monthly item paid however you choose", () => {
  it("is in no account until it's paid, but still counts as to pay and as spending", () => {
    const d = plan();
    expect(fuel(d, DEC)).toMatchObject({ kind: null, id: null, choose: true, plan: 8000, done: false });
    const m = computeMonth(d, DEC);
    expect(m).toMatchObject({ toChoose: 8000, spent: 8000, planned: 8000 });
    expect(m.banks[0].rows.some((r) => r.key === "t:t1")).toBe(false);
    expect(main(d, DEC).closing).toBe(50000);
  });

  it("goes into the account it was paid from, for that month only", () => {
    const d = markPaid(plan(), NOV, "t:t1", { actual: 7600, via: CASH, date: "2026-11-20" });
    expect(fuel(d, NOV)).toMatchObject({ kind: "cash", id: "w1", choose: false, done: true });
    expect(computeMonth(d, NOV)).toMatchObject({ toChoose: 0, spentCash: 7600 });
    expect(fuel(d, DEC)).toMatchObject({ kind: null, choose: true }); // next month's is open again
  });

  it("can be paid in parts from different accounts", () => {
    let d = recordPayment(plan(), DEC, "t:t1", { amount: 3000, via: CARD, date: "2026-12-02" });
    d = recordPayment(d, DEC, "t:t1", { amount: 2000, via: BANK, date: "2026-12-05" });
    const m = computeMonth(d, DEC);
    expect(m.toChoose).toBe(3000); // what's left of it
    expect(m.spentCard).toBe(3000);
    expect(main(d, DEC).closing).toBe(48000);
    const parts = budgetView(d, DEC).parts.find((p) => p.key === "t:t1");
    expect(parts.byAccount.map((a) => [a.via.kind, a.amount])).toEqual([["card", 3000], ["bank", 2000]]);
  });
});

describe("recent ways it was paid", () => {
  it("come newest first, once each", () => {
    let d = markPaid(plan(), NOV, "t:t1", { actual: 8000, via: CASH });
    d = recordPayment(d, DEC, "t:t1", { amount: 1000, via: CARD, date: "2026-12-01" });
    d = recordPayment(d, DEC, "t:t1", { amount: 1000, via: BANK, date: "2026-12-03" });
    expect(recentVias(d, "t:t1", DEC)).toEqual([BANK, CARD, CASH]);
    expect(recentVias(d, "t:t1", NOV)).toEqual([CASH]); // looking back from November
  });

  it("are what's been paid with lately when it's never been paid", () => {
    const d = plan();
    d.months[DEC].extra = [{ id: "x1", name: "Lunch", amount: 900, kind: "card", id2: "c1", flow: "out", date: "2026-12-02" }];
    d.months[DEC].ov = { "x:x1": { done: true } };
    expect(recentVias(d, "t:t1", DEC)).toEqual([CARD]);
  });
});

describe("changing how it's paid", () => {
  it("to however you choose applies from a month on, and earlier months keep their account", () => {
    const d = plan();
    d.templates = [{ id: "t1", name: "Fuel", amount: 8000, flow: "out", active: true, via: CARD }];
    const before = d.templates[0];
    const { via: _v, ...after } = before;
    expect(canApplyToOneMonth("templates", before, after)).toBe(false);
    const next = applyItemChange(d, "templates", before, after, "future", DEC);
    expect(fuel(next, NOV)).toMatchObject({ kind: "card", id: "c1" });
    expect(fuel(next, DEC)).toMatchObject({ kind: null, choose: true });
  });
});

describe("a budget paid however you choose", () => {
  /* Groceries: a 40,000 budget, each payment from whichever account it's paid with. */
  const groceries = () => {
    const d = plan();
    d.templates = [{ id: "t1", name: "Groceries", amount: 40000, flow: "out", active: true, budget: true }];
    return d;
  };

  it("keeps what's left of it as still to pay from any account, and each payment in its own account", () => {
    let d = recordPayment(groceries(), DEC, "t:t1", { amount: 6000, via: CARD, date: "2026-12-02" });
    d = recordPayment(d, DEC, "t:t1", { amount: 4000, via: CASH, date: "2026-12-04" });
    expect(fuel(d, DEC)).toMatchObject({ kind: null, choose: true, budget: true, paid: 10000, remaining: 30000 });
    const m = computeMonth(d, DEC);
    expect(m).toMatchObject({ toChoose: 30000, spentCard: 6000, spentCash: 4000, spent: 40000 });
    const b = budgetView(d, DEC).budgets[0];
    expect(b).toMatchObject({ spent: 10000, left: 30000, via: [] });
    expect(b.byAccount.map((a) => a.via.kind)).toEqual(["card", "cash"]);
    expect(recentVias(d, "t:t1", DEC)).toEqual([CASH, CARD]);
  });

  it("once closed, has nothing more to pay", () => {
    let d = recordPayment(groceries(), NOV, "t:t1", { amount: 6000, via: CARD, date: "2026-11-02", settle: true });
    expect(computeMonth(d, NOV)).toMatchObject({ toChoose: 0, spent: 6000 });
  });
});
