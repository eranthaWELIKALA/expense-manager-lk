// @vitest-environment jsdom
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { blankMonth, computeMonth, setCardBills, setStartBalances } from "../../domain";
import { StartBalancesDialog } from "./StartBalancesDialog";
import { CardBillDialog } from "./CardBillDialog";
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
    fireEvent.click(screen.getByRole("tab", { name: /Cash/ })); // what's typed on each tab is saved together
    fireEvent.change(box("Cash"), { target: { value: "800" } });
    expect(screen.getByText("200.00 less than expected")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(onSave).toHaveBeenCalledWith({ counted: { "bank:b1": 14250, "cash:w1": 800 }, bills: {} });
  });

  it("starts from balances already counted, and clearing one goes back to what's expected", () => {
    const counted = setStartBalances(plan, "2026-11", { "bank:b1": 13900 });
    const onSave = vi.fn();
    render(<StartBalancesDialog plan={counted} monthKey="2026-11" onSave={onSave} onClose={() => {}} />);
    expect(box("Main").value).toBe("13,900");
    expect(screen.getByText("100.00 less than expected")).toBeTruthy();
    fireEvent.change(box("Main"), { target: { value: "" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(onSave).toHaveBeenCalledWith({ counted: { "bank:b1": null }, bills: {} });
  });

  it("in the plan's first month, expects a bank's balance from Setup", () => {
    render(<StartBalancesDialog plan={plan} monthKey="2026-10" onSave={() => {}} onClose={() => {}} />);
    expect(screen.getByText("opening balance in Setup")).toBeTruthy();
    fireEvent.click(screen.getByRole("tab", { name: /Cash/ }));
    expect(screen.getByText(/nothing carried in/)).toBeTruthy();
  });
});

describe("finding an account in the starting balances", () => {
  /* Twelve banks: Bank 1 … Bank 12, Bank 3 already counted at 50 less than expected. */
  const many = () => {
    const d = { ...plan, banks: Array.from({ length: 12 }, (_, i) => ({ id: "k" + (i + 1), name: "Bank " + (i + 1), opening: 100 })) };
    return setStartBalances(d, "2026-11", { "bank:k3": 50 });
  };

  it("shows a page at a time, and keeps what's typed on other pages", () => {
    const onSave = vi.fn();
    render(<StartBalancesDialog plan={many()} monthKey="2026-11" onSave={onSave} onClose={() => {}} />);
    expect(screen.getByText("1–8 of 12 banks")).toBeTruthy();
    fireEvent.change(box("Bank 2"), { target: { value: "120" } });
    fireEvent.click(screen.getByRole("button", { name: "Page 2" }));
    expect(screen.queryByLabelText(/^Bank 2:/)).toBeNull();
    fireEvent.change(box("Bank 12"), { target: { value: "90" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(onSave.mock.calls[0][0].counted).toEqual({ "bank:k2": 120, "bank:k12": 90 });
  });

  it("searches by name, and filters to the ones not what was expected", () => {
    render(<StartBalancesDialog plan={many()} monthKey="2026-11" onSave={() => {}} onClose={() => {}} />);
    fireEvent.change(screen.getByRole("searchbox", { name: "Search banks" }), { target: { value: "bank 1" } });
    expect(screen.getAllByLabelText(/balance at the start/).map((x) => x.getAttribute("aria-label").split(":")[0])).toEqual(["Bank 1", "Bank 10", "Bank 11", "Bank 12"]);
    fireEvent.change(screen.getByRole("searchbox", { name: "Search banks" }), { target: { value: "" } });
    fireEvent.change(screen.getByLabelText("Show"), { target: { value: "off" } });
    expect(screen.getAllByLabelText(/balance at the start/).map((x) => x.getAttribute("aria-label").split(":")[0])).toEqual(["Bank 3"]);
  });

  it("opens on the account asked for", () => {
    render(<StartBalancesDialog plan={many()} monthKey="2026-11" focus="bank:k11" onSave={() => {}} onClose={() => {}} />);
    expect(screen.getByText("9–12 of 12 banks")).toBeTruthy();
    render(<StartBalancesDialog plan={plan} monthKey="2026-11" focus="cash:w1" onSave={() => {}} onClose={() => {}} />);
    expect(screen.getAllByRole("tab", { name: /Cash/ }).at(-1).getAttribute("aria-selected")).toBe("true");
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

/* Dec is the plan's first month: the Nov statement of the Visa (due 16 Dec) isn't known. */
const first = {
  v: 6, active: "2026-12", start: "2026-12",
  banks: [{ id: "b1", name: "Main", opening: 0 }], incomes: [], wallets: [], templates: [], installments: [],
  cards: [{ id: "c1", name: "Visa", bank: "b1", statementDay: 25 }],
  months: { "2026-12": blankMonth() },
};

describe("card bills in the starting balances", () => {
  it("lists each card's bill, and saves what the statement says with a note", () => {
    const onSave = vi.fn();
    render(<StartBalancesDialog plan={first} monthKey="2026-12" onSave={onSave} onClose={() => {}} />);
    fireEvent.click(screen.getByRole("tab", { name: /Card bills/ }));
    expect(screen.getByText("Nov statement · pay by 16 Dec · from Main")).toBeTruthy();
    expect(screen.queryByLabelText("Visa: note")).toBeNull(); // only once there's an amount
    fireEvent.change(screen.getByLabelText("Visa: bill to pay in Dec 2026"), { target: { value: "48250.50" } });
    fireEvent.change(screen.getByLabelText("Visa: note"), { target: { value: "incl. 1,200 interest" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(onSave).toHaveBeenCalledWith({ counted: {}, bills: { c1: { amount: 48250.5, note: "incl. 1,200 interest" } } });
  });

  it("starts from a bill already set; clearing it goes back to the plan's figure", () => {
    const onSave = vi.fn();
    render(<StartBalancesDialog plan={setCardBills(first, "2026-12", { c1: { amount: 900, note: "fee" } })} monthKey="2026-12" onSave={onSave} onClose={() => {}} />);
    fireEvent.click(screen.getByRole("tab", { name: /Card bills/ }));
    expect(screen.getByLabelText("Visa: note").value).toBe("fee");
    fireEvent.change(screen.getByLabelText("Visa: bill to pay in Dec 2026"), { target: { value: "" } });
    fireEvent.change(screen.getByLabelText("Visa: note"), { target: { value: "" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(onSave).toHaveBeenCalledWith({ counted: {}, bills: { c1: null } });
  });
});

describe("CardBillDialog", () => {
  /* Nov–Dec: 1,000 charged on the Visa in Nov is Dec's bill; Nov's own bill (the Oct statement, 800) is unpaid. */
  const later = setCardBills({
    ...first, start: "2026-11", months: {
      "2026-11": { ...blankMonth(), extra: [{ id: "x1", name: "Shop", amount: 1000, kind: "card", id2: "c1", flow: "out", date: "2026-11-10" }], ov: { "x:x1": { done: true } } },
      "2026-12": blankMonth(),
    },
  }, "2026-11", { c1: { amount: 800 } });

  it("starts on the plan's figure, offers last month's unpaid bill, and saves the amount with a note", () => {
    const onSave = vi.fn();
    render(<CardBillDialog plan={later} monthKey="2026-12" cardId="c1" onSave={onSave} onClose={() => {}} />);
    expect(screen.getByLabelText("Amount to pay").value).toBe("1,000");
    expect(screen.getByText("The plan works out 1,000.00 from what's on the card in Nov 2026.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "add it to this bill" }));
    expect(screen.getByLabelText("Amount to pay").value).toBe("1,800");
    expect(screen.getByLabelText("Note").value).toBe("incl. 800.00 left unpaid from Nov 2026");
    fireEvent.click(screen.getByRole("button", { name: "Save bill" }));
    expect(onSave).toHaveBeenCalledWith("c1", { amount: 1800, note: "incl. 800.00 left unpaid from Nov 2026" });
  });

  it("keeps just a note when the amount is the plan's, and can go back to the plan's figure", () => {
    const onSave = vi.fn();
    const { unmount } = render(<CardBillDialog plan={later} monthKey="2026-12" cardId="c1" onSave={onSave} onClose={() => {}} />);
    expect(screen.queryByRole("button", { name: "Use the plan's figure" })).toBeNull();
    fireEvent.change(screen.getByLabelText("Note"), { target: { value: "checked" } });
    fireEvent.click(screen.getByRole("button", { name: "Save bill" }));
    expect(onSave).toHaveBeenLastCalledWith("c1", { note: "checked" });
    unmount();
    render(<CardBillDialog plan={setCardBills(later, "2026-12", { c1: { note: "checked" } })} monthKey="2026-12" cardId="c1" onSave={onSave} onClose={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: "Use the plan's figure" }));
    expect(onSave).toHaveBeenLastCalledWith("c1", null);
  });
});
