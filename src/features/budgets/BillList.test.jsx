// @vitest-environment jsdom
import React from "react";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { blankMonth, budgetView, markPaid, recordPayment } from "../../domain";
import { BillList } from "./BillList";

beforeAll(() => { vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date(2026, 7, 22, 10)); }); // 22 Aug
afterAll(() => vi.useRealTimers());
afterEach(cleanup);

const B1 = { kind: "bank", id: "b1" }, CASH = { kind: "cash", id: "w1" };
const AUG = "2026-08";
/* Rent is due on the 5th, Water on the 28th, the Phone is paid however you choose and Internet is part paid. */
const base = () => ({
  v: 6, active: AUG, start: AUG,
  banks: [{ id: "b1", name: "Main", opening: 100000 }], incomes: [], cards: [], installments: [],
  wallets: [{ id: "w1", name: "Daily cash", from: "b1", amount: 0 }],
  templates: [
    { id: "r", name: "Rent", amount: 50000, via: B1, flow: "out", day: 5 },
    { id: "w", name: "Water", amount: 1500, via: B1, flow: "out", day: 28 },
    { id: "p", name: "Phone", amount: 2000, flow: "out" },
    { id: "i", name: "Internet", amount: 6000, via: B1, flow: "out" },
    { id: "g", name: "Groceries", amount: 40000, via: B1, flow: "out", budget: true },
  ],
  months: { [AUG]: blankMonth() },
});
const show = (d, props = {}) => render(<MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}><BillList plan={d} bills={budgetView(d, AUG).bills} {...props} /></MemoryRouter>);
const rows = () => within(screen.getByRole("list", { name: "Bills in Aug 2026" })).getAllByRole("listitem");
const row = (name) => rows().find((r) => r.querySelector(".bill-t b").textContent === name);

describe("BillList", () => {
  it("lists every monthly bill, not the budgets, each with where it's paid from and when it's due", () => {
    let d = base();
    d = recordPayment(d, AUG, "t:i", { amount: 2500, via: B1, date: "2026-08-10" });
    show(d);
    expect(rows().map((r) => r.querySelector(".bill-t b").textContent)).toEqual(["Rent", "Water", "Phone", "Internet"]);
    expect(row("Rent").textContent).toMatch(/From Main.*50,000\.00.*Was due 5 Aug/);
    expect(row("Water").textContent).toMatch(/From Main.*1,500\.00.*Due 28 Aug/);
    expect(row("Phone").textContent).toMatch(/Paid however you choose.*2,000\.00.*To pay/);
    expect(row("Internet").textContent).toMatch(/Paid with Main · 1 payment.*6,000\.00.*3,500\.00 left.*2,500\.00 paid/);
  });

  it("shows a paid bill with what it really cost and how it was paid", () => {
    const d = markPaid(base(), AUG, "t:r", { actual: 48000, via: CASH, date: "2026-08-04" });
    show(d);
    expect(row("Rent").textContent).toMatch(/Paid with Daily cash.*48,000\.00.*planned 50,000\.00.*Paid 4 Aug/);
  });

  it("marks a bill paid, or takes the tick back", () => {
    const d = markPaid(base(), AUG, "t:r", { actual: 50000, date: "2026-08-04" });
    const onPay = vi.fn(), onUnpay = vi.fn();
    show(d, { onPay, onUnpay });
    fireEvent.click(within(row("Water")).getByRole("button", { name: "Mark paid: Water" }));
    expect(onPay.mock.calls[0][0]).toMatchObject({ key: "t:w", plan: 1500 });
    fireEvent.click(within(row("Rent")).getByRole("button", { name: "Mark Rent unpaid" }));
    expect(onUnpay.mock.calls[0][0]).toMatchObject({ key: "t:r" });
  });

  it("adds to a bill paid in parts, and can't be changed by a viewer", () => {
    const d = recordPayment(base(), AUG, "t:i", { amount: 2500, via: B1, date: "2026-08-10" });
    show(d, { onPay: () => {} });
    expect(within(row("Internet")).getByRole("button", { name: "Add a payment to Internet" })).toBeTruthy();
    cleanup();
    show(d);
    expect(screen.queryAllByRole("button")).toEqual([]);
  });
});
