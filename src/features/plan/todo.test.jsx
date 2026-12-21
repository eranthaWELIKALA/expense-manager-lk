// @vitest-environment jsdom
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { blankMonth, computeMonth, fmt, setCardBills, setOverride } from "../../domain";
import { AccountDetail } from "./AccountDetail";
import { isOpen, monthAccounts, todoOf } from "./accounts";

/* Whether a bill is overdue depends on today: pin it (only Date, so React's timers run as usual). */
const today = (iso) => { vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date(iso + "T12:00:00")); };
afterEach(() => { cleanup(); vi.useRealTimers(); });

const DEC = "2026-12";
/* Visa bills Main (statement on the 25th: the Nov statement is due 16 Dec); the store card has no bank. */
const plan = {
  v: 6, active: DEC, start: DEC,
  banks: [{ id: "b1", name: "Main", opening: 100000 }],
  incomes: [], wallets: [], installments: [],
  templates: [{ id: "t1", name: "Rent", amount: 40000, via: { kind: "bank", id: "b1" } }],
  cards: [{ id: "c1", name: "Visa", bank: "b1", statementDay: 25 }, { id: "c2", name: "Store card" }],
  months: { [DEC]: blankMonth() },
};
const withBills = setCardBills(plan, DEC, { c1: { amount: 30000 }, c2: { amount: 5000 } });
const todo = (d) => {
  const accounts = monthAccounts(d, computeMonth(d, DEC), DEC);
  const all = [...accounts.banks, ...accounts.wallets, ...accounts.cards];
  return todoOf(accounts, all.flatMap((a) => a.rows.filter(isOpen).map((line) => ({ line, account: a }))));
};

describe("To do", () => {
  it("lists every card bill still to pay, a bank behind it or not, in place of the bank's bill line", () => {
    const t = todo(withBills);
    expect(t.bills.map((c) => [c.name, c.bill.left, c.bankName])).toEqual([["Visa", 30000, "Main"], ["Store card", 5000, undefined]]);
    expect(t.billsLeft).toBe(35000);
    expect(t.rows.map((r) => r.line.label)).toEqual(["Rent"]); // not "Visa bill" a second time
    expect(t.count).toBe(3);
  });

  it("drops a bill once it's paid", () => {
    const t = todo(setOverride(withBills, DEC, "b:c1", "done", true));
    expect(t.bills.map((c) => c.name)).toEqual(["Store card"]);
    expect(t.count).toBe(2);
  });

  it("shows the bills first, what's left on each, and pays a card from there", () => {
    today("2026-12-05");
    const { bills, rows } = todo(withBills);
    const onPayCard = vi.fn();
    render(<AccountDetail account={null} openRows={rows} bills={bills} onPayCard={onPayCard} />);
    expect(screen.getByRole("heading", { name: "To do" })).toBeTruthy();
    expect(screen.getByText("Card bills to pay · 2")).toBeTruthy();
    expect(screen.getByText("Lines to tick · 1")).toBeTruthy();
    expect(screen.getByText("Visa bill")).toBeTruthy();
    expect(screen.getByText(/pay by 16 Dec · from Main/)).toBeTruthy();
    expect(screen.getByText(/from any bank/)).toBeTruthy();
    expect(screen.queryByText(/overdue/)).toBeNull();
    expect(screen.getAllByText(fmt(75000)).length).toBeGreaterThan(0); // still to pay: rent and both bills
    fireEvent.click(screen.getByRole("button", { name: "Pay Store card" }));
    expect(onPayCard).toHaveBeenCalledWith("c2");
  });

  it("flags a bill that's past its date", () => {
    today("2026-12-20");
    const { bills } = todo(withBills);
    render(<AccountDetail account={null} openRows={[]} bills={bills} onPayCard={() => {}} />);
    expect(screen.getByText("overdue since 16 Dec")).toBeTruthy();
    expect(screen.queryByText(/Lines to tick ·/)).toBeNull(); // no lines: just the bills, no "all done"
    expect(screen.queryByText(/ticked off and paid/)).toBeNull();
  });

  it("has no Pay buttons when read-only, and says when everything's done", () => {
    const { bills, rows } = todo(withBills);
    render(<AccountDetail account={null} openRows={rows} bills={bills} />);
    expect(screen.queryByRole("button", { name: /^Pay / })).toBeNull();
    cleanup();
    render(<AccountDetail account={null} openRows={[]} bills={[]} />);
    expect(screen.getByText("Everything this month is ticked off and paid.")).toBeTruthy();
  });
});
