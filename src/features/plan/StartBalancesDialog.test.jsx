// @vitest-environment jsdom
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { blankMonth, computeMonth, setStartBalances } from "../../domain";
import { StartBalancesDialog } from "./StartBalancesDialog";
import { RollDialog } from "./RollDialog";
import { monthAccounts } from "./accounts";

afterEach(cleanup);

/* Oct–Nov: Main hands 14,000 into Nov (10,000 + 5,000 salary − 1,000 cash); Cash hands 1,000. */
const plan = {
  v: 6, active: "2026-11", start: "2026-10",
  banks: [{ id: "b1", name: "Main", opening: 10000 }],
  incomes: [{ id: "in1", name: "Job", active: true, splits: [{ bank: "b1", amount: 5000 }] }],
  wallets: [{ id: "w1", name: "Cash", from: "b1", amount: 1000 }],
  cards: [], templates: [], installments: [],
  months: { "2026-10": blankMonth(), "2026-11": blankMonth() },
};
const box = (name, month = "Nov 2026") => screen.getByLabelText(`${name}: balance at the start of ${month}`);

describe("StartBalancesDialog", () => {
  it("shows what's expected, how what you type compares, and saves only what you entered", () => {
    const onSave = vi.fn();
    render(<StartBalancesDialog plan={plan} monthKey="2026-11" onSave={onSave} onClose={() => {}} />);
    expect(screen.getByText("carried from Oct 2026")).toBeTruthy();
    fireEvent.change(box("Main"), { target: { value: "14250" } });
    expect(screen.getByText("250.00 more than expected")).toBeTruthy();
    fireEvent.change(box("Cash"), { target: { value: "800" } });
    expect(screen.getByText("200.00 less than expected")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Save balances" }));
    expect(onSave).toHaveBeenCalledWith({ "bank:b1": 14250, "cash:w1": 800 });
  });

  it("starts from balances already counted, and clearing one goes back to what's expected", () => {
    const counted = setStartBalances(plan, "2026-11", { "bank:b1": 13900 });
    const onSave = vi.fn();
    render(<StartBalancesDialog plan={counted} monthKey="2026-11" onSave={onSave} onClose={() => {}} />);
    expect(box("Main").value).toBe("13,900");
    expect(screen.getByText("100.00 less than expected")).toBeTruthy();
    fireEvent.change(box("Main"), { target: { value: "" } });
    fireEvent.click(screen.getByRole("button", { name: "Save balances" }));
    expect(onSave).toHaveBeenCalledWith({ "bank:b1": null });
  });

  it("in the plan's first month, expects a bank's balance from Setup", () => {
    render(<StartBalancesDialog plan={plan} monthKey="2026-10" onSave={() => {}} onClose={() => {}} />);
    expect(screen.getByText("opening balance in Setup")).toBeTruthy();
    expect(screen.getByText(/nothing carried in/)).toBeTruthy();
  });
});

describe("RollDialog", () => {
  it("lets you enter what next month really starts with", () => {
    const onConfirm = vi.fn();
    render(<RollDialog plan={plan} monthKey="2026-10" onConfirm={onConfirm} onClose={() => {}} />);
    fireEvent.change(box("Main"), { target: { value: "13,990" } });
    expect(screen.getByText("10.00 less than expected")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Open Nov 26" }));
    expect(onConfirm).toHaveBeenCalledWith({ "bank:b1": 13990 });
  });
});

describe("a correction in the account", () => {
  it("is its first line, settled, between what was handed across and what was really there", () => {
    const d = setStartBalances(plan, "2026-11", { "bank:b1": 14250 });
    const main = monthAccounts(d, computeMonth(d, "2026-11"), "2026-11").banks[0];
    expect(main).toMatchObject({ opening: 14000, start: 14250 });
    expect(main.rows[0]).toMatchObject({ key: "adj:bank:b1", label: "Balance correction", tag: "bank showed 14,250.00", flow: "in", plan: 250, done: true, bal: 14250 });
    expect(main.opening + main.inSum - main.outSum).toBeCloseTo(main.closing);
    const none = monthAccounts(plan, computeMonth(plan, "2026-11"), "2026-11").banks[0];
    expect(none.rows.some((r) => r.origin === "adjust")).toBe(false);
  });
});
