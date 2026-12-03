import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { addTransfer, blankMonth, computeMonth, markPaid, recordPayment } from "./index";

const NOV = "2026-11";
const B1 = { kind: "bank", id: "b1" };
/* Main starts with 50,000; a 100,000 salary comes in. Rent 30,000, groceries a 20,000 budget, the phone 4,000 on the card. */
const plan = () => ({
  v: 6, active: NOV, start: NOV,
  banks: [{ id: "b1", name: "Main", opening: 50000 }],
  wallets: [{ id: "w1", name: "Cash", banks: ["b1"], from: "b1", amount: 0 }],
  cards: [{ id: "c1", name: "Visa", bank: "b1" }],
  incomes: [{ id: "in1", name: "Job", active: true, splits: [{ bank: "b1", amount: 100000 }] }],
  templates: [
    { id: "r", name: "Rent", amount: 30000, via: B1, flow: "out" },
    { id: "g", name: "Groceries", amount: 20000, via: B1, flow: "out", budget: true },
    { id: "p", name: "Phone", amount: 4000, via: { kind: "card", id: "c1" }, flow: "out" },
  ],
  installments: [],
  months: { [NOV]: blankMonth() },
});
const started = () => {
  let d = markPaid(plan(), NOV, "t:r", { actual: 30000 });
  d = recordPayment(d, NOV, "t:g", { amount: 5000, via: B1, date: "2026-11-04" });
  return addTransfer(d, NOV, { from: B1, to: { kind: "cash", id: "w1" }, amount: 10000, date: "2026-11-02" });
};

beforeAll(() => { vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date(2026, 10, 10, 10)); }); // 10 Nov: the budget's still open
afterAll(() => vi.useRealTimers());

describe("a month's received and pending money", () => {
  it("keeps what's been received or paid apart from what's still to come", () => {
    const m = computeMonth(started(), NOV);
    expect(m).toMatchObject({ received: 0, toReceive: 100000, incomeLines: 1, incomeDone: 0 });
    expect(m).toMatchObject({ paidOut: 35000, toPay: 19000 }); // rent and 5,000 of groceries; 15,000 of groceries and the phone
    expect(m).toMatchObject({ inBankNow: 5000, inCashNow: 10000 }); // 50,000 − 30,000 − 5,000 − 10,000 taken out as cash
    expect(m.inBank).toBe(5000 + 100000 - 15000); // at the end of the month, once everything's happened (the phone is billed in Dec)
  });

  it("counts a salary once it's received, at what came in", () => {
    const m = computeMonth(markPaid(started(), NOV, "s:in1:0", { actual: 98000 }), NOV);
    expect(m).toMatchObject({ received: 98000, toReceive: 0, incomeDone: 1, inBankNow: 103000 });
  });

  it("counts money in from outside as received", () => {
    const d = addTransfer(started(), NOV, { from: null, to: B1, amount: 2500, date: "2026-11-09", note: "Sold the bike" });
    expect(computeMonth(d, NOV)).toMatchObject({ received: 2500, toReceive: 100000, incomeLines: 2 });
  });
});
