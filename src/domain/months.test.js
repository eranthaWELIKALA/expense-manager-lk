import { afterEach, describe, expect, it, vi } from "vitest";
import {
  addOneOff, addTransfer, billsIn, blankMonth, computeMonth, defaultDateFor, lines, monthRange, monthsBetween, normalizePlan, recordPayment,
} from "./index";

const OCT = "2026-10", NOV = "2026-11", DEC = "2026-12";
const BANK = { kind: "bank", id: "b1" }, CASH = { kind: "cash", id: "w1" };

/* Oct–Dec. Card c1 has a statement on the 25th. */
const plan = (extra = {}) => ({
  v: 6, active: DEC, start: OCT,
  banks: [{ id: "b1", name: "Main", opening: 10000 }],
  incomes: [{ id: "in1", name: "Job", active: true, splits: [{ bank: "b1", amount: 5000 }] }],
  wallets: [{ id: "w1", name: "Cash", from: "b1", amount: 1000 }],
  cards: [{ id: "c1", name: "Card", bank: "b1", statementDay: 25 }],
  templates: [], installments: [],
  months: { [OCT]: blankMonth(), [NOV]: blankMonth(), [DEC]: blankMonth() },
  ...extra,
});
const spend = (d, mk, ref, date, amount = 100, name = "Spend") =>
  addOneOff(d, mk, { kind: ref.kind, targetId: ref.id, name, amount, date, paid: true });
const names = (d, mk) => (d.months[mk].extra || []).map((e) => e.name);

describe("months", () => {
  it("are calendar months", () => {
    expect(monthRange(NOV)).toEqual({ from: "2026-11-01", to: "2026-11-30" });
    expect(monthRange("2028-02")).toEqual({ from: "2028-02-01", to: "2028-02-29" });
    expect(monthsBetween(OCT, DEC)).toEqual([OCT, NOV, DEC]);
    expect(monthsBetween(DEC, OCT)).toEqual([]);
  });

  it("start a form on today when it's this month or the one either side, otherwise on the month's 1st", () => {
    expect(defaultDateFor(DEC, "2026-11-28")).toBe("2026-11-28"); // the salary came early: spending for December
    expect(defaultDateFor(NOV, "2026-12-02")).toBe("2026-12-02");
    expect(defaultDateFor("2027-03", "2026-12-02")).toBe("2027-03-01");
    expect(defaultDateFor("2026-06", "2026-12-02")).toBe("2026-06-01");
  });
});

describe("the month a payment is in", () => {
  it("is the one it was recorded in, whatever its date: its spending, its balances, and the date it keeps", () => {
    const base = plan();
    const d = spend(base, DEC, CASH, "2026-11-28", 300, "Bread");
    expect([names(d, NOV), names(d, DEC)]).toEqual([[], ["Bread"]]);
    const dec = computeMonth(d, DEC);
    expect(dec.spentCash - computeMonth(base, DEC).spentCash).toBe(300);
    expect(computeMonth(d, NOV)).toMatchObject({ spentCash: computeMonth(base, NOV).spentCash });
    expect(dec.wallets[0].closing).toBe(computeMonth(base, DEC).wallets[0].closing - 300);
    expect(dec.ls.find((l) => l.label === "Bread")).toMatchObject({ date: "2026-11-28", tag: "28 Nov" });
  });

  it("shows in date order through the month", () => {
    const d = spend(spend(plan(), DEC, BANK, "2026-12-02", 10, "Later"), DEC, BANK, "2026-11-28", 10, "Earlier");
    expect(computeMonth(d, DEC).banks[0].rows.filter((r) => r.origin === "oneoff").map((r) => r.label)).toEqual(["Earlier", "Later"]);
  });

  it("is the one a transfer was recorded in, too", () => {
    const d = addTransfer(plan(), NOV, { from: BANK, to: CASH, amount: 1000, date: "2026-12-03" });
    expect([d.months[NOV].transfers.length, d.months[DEC].transfers.length]).toEqual([1, 0]);
    expect(computeMonth(d, NOV).wallets[0].closing).toBe(computeMonth(plan(), NOV).wallets[0].closing + 1000);
  });
});

describe("card statements", () => {
  it("a charge is on the statement of the month it was recorded in, whatever its date", () => {
    const d = spend(plan(), NOV, { kind: "card", id: "c1" }, "2026-11-28", 200); // after the 25th, still November's
    expect(computeMonth(d, NOV).cards[0]).toMatchObject({ charged: 200, due: 200, next: { cycle: NOV, statement: "2026-11-25" } });
    expect(computeMonth(d, DEC).spentCard).toBe(0);
  });

  it("a monthly item is on its own month's statement, whatever its day", () => {
    const d = plan();
    d.templates = [{ id: "t1", name: "Streaming", amount: 40, via: { kind: "card", id: "c1" }, flow: "out", startMonth: NOV, day: 28 }];
    expect(lines(d, DEC).find((l) => l.key === "b:c1")).toMatchObject({ plan: 40, cycle: NOV });
  });

  it("a bill falls in the month its pay-by date is in", () => {
    const c = { id: "c1", name: "Card", bank: "b1", statementDay: 20, payDays: 14 };
    expect(billsIn(c, NOV).map((b) => b.due)).toEqual(["2026-11-03"]); // the Oct statement (20 Oct), paid by 3 Nov
    expect(billsIn(c, DEC).map((b) => b.cycle)).toEqual([NOV]);
  });
});

describe("today's month", () => {
  afterEach(() => vi.useRealTimers());

  it("runs to its last day: budgets stay open, and auto-debits are paid once their day in the month passes", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 9, 31, 12)); // 31 Oct
    const d = plan();
    d.templates = [{ id: "t1", name: "Groceries", amount: 500, via: BANK, flow: "out", budget: true }];
    d.installments = [{ id: "i1", name: "Loan", mode: "term", total: 1200, months: 12, startMonth: OCT, day: 4, via: BANK, auto: true }];
    const spent = recordPayment(d, OCT, "t:t1", { amount: 100, via: BANK, date: "2026-10-10" });
    expect(lines(spent, OCT).find((l) => l.key === "t:t1")).toMatchObject({ done: false, paid: 100 });
    expect(lines(d, OCT).find((l) => l.key === "i:i1")).toMatchObject({ done: true }); // 4 Oct has passed
    expect(lines(d, NOV).find((l) => l.key === "i:i1")).toMatchObject({ done: false }); // 4 Nov hasn't
  });
});

describe("plans saved with a month start (v5)", () => {
  it("drop the month start and months' own dates, and leave everything in the month it's in", () => {
    const old = plan({ v: 5, monthStart: 25, monthStarts: { [DEC]: "2026-11-28" } });
    old.months[DEC] = { ...blankMonth(), extra: [{ id: "x1", name: "Bread", amount: 50, kind: "cash", id2: "w1", flow: "out", date: "2026-11-26" }], ov: { "x:x1": { done: true } } };
    const d = normalizePlan(old);
    expect(d.v).toBe(6);
    expect(d).not.toHaveProperty("monthStart");
    expect(d).not.toHaveProperty("monthStarts");
    expect([names(d, NOV), names(d, DEC)]).toEqual([[], ["Bread"]]);
    expect(d.months[DEC].ov["x:x1"]).toEqual({ done: true });
  });
});
