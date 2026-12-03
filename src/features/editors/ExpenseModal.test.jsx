// @vitest-environment jsdom
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { blankMonth } from "../../domain";
import { NewExpenseModal, RecordPaymentModal } from "./ExpenseModal";
import { RecurringModal } from "./itemModals";

afterEach(cleanup);

const plan = {
  v: 4, active: "2026-08", start: "2026-08",
  banks: [{ id: "b1", name: "Main", opening: 1000 }], incomes: [], wallets: [],
  cards: [{ id: "c1", name: "Visa", bank: "b1" }],
  templates: [{ id: "t1", name: "Rent", amount: 2000, via: { kind: "bank", id: "b1" }, flow: "out" }],
  installments: [], months: { "2026-08": blankMonth() },
};

const setup = () => {
  const onSave = vi.fn();
  render(<RecordPaymentModal plan={plan} monthKey="2026-08" onSave={onSave} onClose={() => {}} />);
  fireEvent.change(screen.getByLabelText("Date"), { target: { value: "2026-08-05" } });
  return onSave;
};

describe("RecordPaymentModal", () => {
  it("searches an existing bill, prefills it, and records the real amount, method and date", async () => {
    const onSave = setup();
    const box = screen.getByRole("combobox", { name: "What for" });
    fireEvent.change(box, { target: { value: "ren" } });
    fireEvent.keyDown(box, { key: "Enter" }); // first match
    expect(box.value).toBe("Rent");
    expect(screen.getByLabelText("Amount paid").value).toBe("2,000");
    fireEvent.change(screen.getByLabelText("Amount paid"), { target: { value: "1950" } });
    fireEvent.change(screen.getByLabelText("Paid with"), { target: { value: "card|c1" } });
    fireEvent.click(screen.getByRole("button", { name: "Record part payment" })); // 1,950 of 2,000
    await vi.waitFor(() => expect(onSave).toHaveBeenCalled());
    expect(onSave.mock.calls[0][0]).toMatchObject({
      type: "pay", monthKey: "2026-08", line: { key: "t:t1" },
      payment: { amount: 1950, via: { kind: "card", id: "c1" }, date: "2026-08-05", settle: false },
    });
  });

  it("records part of a bill, and 'settles it' when ticked", async () => {
    const onSave = setup();
    const box = screen.getByRole("combobox", { name: "What for" });
    fireEvent.change(box, { target: { value: "rent" } });
    fireEvent.keyDown(box, { key: "Enter" });
    fireEvent.change(screen.getByLabelText("Amount paid"), { target: { value: "500" } });
    expect(screen.getByText(/1,500.00 will still be left/)).toBeTruthy();
    expect(screen.getByRole("checkbox", { name: /This settles it/ }).checked).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: "Record part payment" }));
    await vi.waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    expect(onSave.mock.calls[0][0].payment).toMatchObject({ amount: 500, settle: false });
    fireEvent.click(screen.getByRole("checkbox", { name: /This settles it/ }));
    const markPaid = screen.getByRole("button", { name: "Mark paid" });
    await vi.waitFor(() => expect(markPaid.disabled).toBe(false)); // the first save has finished
    fireEvent.click(markPaid);
    await vi.waitFor(() => expect(onSave).toHaveBeenCalledTimes(2));
    expect(onSave.mock.calls[1][0].payment).toMatchObject({ amount: 500, settle: true });
  });

  it("records something not in the plan as a paid one-time payment", async () => {
    const onSave = setup();
    fireEvent.change(screen.getByRole("combobox", { name: "What for" }), { target: { value: "Taxi" } });
    expect(screen.getByRole("option", { name: /New payment “Taxi”/ })).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Amount"), { target: { value: "900" } });
    fireEvent.click(screen.getByRole("button", { name: "Record payment" }));
    await vi.waitFor(() => expect(onSave).toHaveBeenCalled());
    expect(onSave.mock.calls[0][0]).toMatchObject({
      type: "once", monthKey: "2026-08",
      item: { name: "Taxi", amount: 900, kind: "card", targetId: "c1", date: "2026-08-05", paid: true },
    });
  });
});

describe("NewExpenseModal — installment", () => {
  it("can start before the plan; earlier payments count as already made", async () => {
    const onSave = vi.fn();
    render(<NewExpenseModal plan={plan} monthKey="2026-08" onSave={onSave} onClose={() => {}} />);
    fireEvent.click(screen.getByRole("radio", { name: /Installment/ }));
    fireEvent.change(screen.getByLabelText("What for"), { target: { value: "Phone" } });
    fireEvent.change(screen.getByLabelText("Total price"), { target: { value: "120000" } });
    fireEvent.change(screen.getByLabelText("Months"), { target: { value: "12" } });
    expect(screen.getByLabelText("First payment: month").value).toBe("8"); // the month on screen
    fireEvent.change(screen.getByLabelText("First payment: month"), { target: { value: "1" } });
    fireEvent.change(screen.getByLabelText("Due day"), { target: { value: "10" } });
    expect(screen.getByText(/7 payments already made, so Aug 26 is payment 8 of 12/)).toBeTruthy();
    expect(screen.getByText("First payment in Jan 2026 on the 10th, then monthly.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Add installment" }));
    await vi.waitFor(() => expect(onSave).toHaveBeenCalled());
    expect(onSave.mock.calls[0][0]).toMatchObject({ type: "installment", item: { name: "Phone", startMonth: "2026-01", day: 10, months: 12 } });
  });

  it("takes the monthly amount or the total — the other follows", async () => {
    const onSave = vi.fn();
    render(<NewExpenseModal plan={plan} monthKey="2026-08" onSave={onSave} onClose={() => {}} />);
    fireEvent.click(screen.getByRole("radio", { name: /Installment/ }));
    fireEvent.change(screen.getByLabelText("What for"), { target: { value: "Car" } });
    fireEvent.change(screen.getByLabelText("Months"), { target: { value: "60" } });
    fireEvent.change(screen.getByLabelText("Pay each month"), { target: { value: "125,000" } });
    expect(screen.getByLabelText("Total price").value).toBe("7,500,000.00");
    fireEvent.change(screen.getByLabelText("Months"), { target: { value: "48" } }); // keeps the monthly amount you typed
    expect(screen.getByLabelText("Total price").value).toBe("6,000,000.00");
    fireEvent.change(screen.getByLabelText("Total price"), { target: { value: "4800000" } });
    expect(screen.getByLabelText("Pay each month").value).toBe("100,000.00");
    fireEvent.click(screen.getByRole("button", { name: "Add installment" }));
    await vi.waitFor(() => expect(onSave).toHaveBeenCalled());
    expect(onSave.mock.calls[0][0].item).toMatchObject({ mode: "term", total: 4800000, months: 48 });
    expect(onSave.mock.calls[0][0].item).not.toHaveProperty("monthly");
  });
});

describe("RecordPaymentModal — the month a payment is in", () => {
  /* Amex has a statement on the 20th. */
  const twoMonths = {
    ...plan, active: "2026-09",
    wallets: [{ id: "w1", name: "Cash", from: "b1", amount: 0 }],
    cards: [{ id: "c1", name: "Visa", bank: "b1" }, { id: "c2", name: "Amex", bank: "b1", statementDay: 20 }],
    months: { "2026-08": blankMonth(), "2026-09": blankMonth() },
  };
  const record = (name, via, date, month) => {
    const onSave = vi.fn();
    render(<RecordPaymentModal plan={twoMonths} monthKey="2026-09" onSave={onSave} onClose={() => {}} />);
    if (month) fireEvent.change(screen.getByLabelText("Month"), { target: { value: month } });
    fireEvent.change(screen.getByLabelText("Date"), { target: { value: date } });
    fireEvent.change(screen.getByLabelText("Paid with"), { target: { value: via } });
    fireEvent.change(screen.getByRole("combobox", { name: "What for" }), { target: { value: name } });
    fireEvent.change(screen.getByLabelText("Amount"), { target: { value: "200" } });
    return onSave;
  };

  it("starts on the month on screen, and records in it whatever the date", async () => {
    const onSave = record("Bread", "cash|w1", "2026-08-28"); // the salary came early: September's spending
    expect(screen.getByLabelText("Month").value).toBe("2026-09");
    fireEvent.click(screen.getByRole("button", { name: "Record payment" }));
    await vi.waitFor(() => expect(onSave).toHaveBeenCalled());
    expect(onSave.mock.calls[0][0]).toMatchObject({ type: "once", monthKey: "2026-09", item: { kind: "cash", date: "2026-08-28" } });
  });

  it("records in the month you pick", async () => {
    const onSave = record("Bread", "cash|w1", "2026-09-03", "2026-08");
    expect(screen.getByText("Records a new one-time payment in Aug 2026.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Record payment" }));
    await vi.waitFor(() => expect(onSave).toHaveBeenCalled());
    expect(onSave.mock.calls[0][0]).toMatchObject({ type: "once", monthKey: "2026-08", item: { date: "2026-09-03" } });
  });

  it("a card charge goes on the statement of the month you pick", async () => {
    const onSave = record("Shoes", "card|c2", "2026-08-25");
    expect(screen.getByText("Goes on the card's Sep statement.")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Month"), { target: { value: "2026-08" } });
    expect(screen.getByText("Goes on the card's Aug statement.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Record payment" }));
    await vi.waitFor(() => expect(onSave).toHaveBeenCalled());
    expect(onSave.mock.calls[0][0]).toMatchObject({ type: "once", monthKey: "2026-08" });
  });

  it("finds the bills of the month you pick", async () => {
    const onSave = vi.fn();
    render(<RecordPaymentModal plan={twoMonths} monthKey="2026-09" onSave={onSave} onClose={() => {}} />);
    fireEvent.change(screen.getByLabelText("Month"), { target: { value: "2026-08" } });
    const box = screen.getByRole("combobox", { name: "What for" });
    fireEvent.change(box, { target: { value: "rent" } });
    fireEvent.keyDown(box, { key: "Enter" });
    fireEvent.click(screen.getByRole("button", { name: "Mark paid" }));
    await vi.waitFor(() => expect(onSave).toHaveBeenCalled());
    expect(onSave.mock.calls[0][0]).toMatchObject({ type: "pay", monthKey: "2026-08", line: { key: "t:t1" } });
  });

  it("offers every month from the plan's first", () => {
    render(<RecordPaymentModal plan={twoMonths} monthKey="2026-09" onSave={() => {}} onClose={() => {}} />);
    const months = [...screen.getByLabelText("Month").querySelectorAll("option")].map((o) => o.value);
    expect(months.slice(0, 3)).toEqual(["2026-08", "2026-09", "2026-10"]);
  });
});

describe("NewExpenseModal — the month it starts in", () => {
  it("a monthly bill starts in the month you pick, due on the day you give", async () => {
    const onSave = vi.fn();
    render(<NewExpenseModal plan={plan} monthKey="2026-08" onSave={onSave} onClose={() => {}} />);
    fireEvent.change(screen.getByLabelText("What for"), { target: { value: "Electricity" } });
    fireEvent.change(screen.getByLabelText("Amount each month"), { target: { value: "9000" } });
    expect(screen.getByLabelText("Starts in").value).toBe("2026-08");
    fireEvent.change(screen.getByLabelText("Starts in"), { target: { value: "2026-09" } });
    fireEvent.change(screen.getByLabelText("Due day"), { target: { value: "20" } });
    expect(screen.getByText("Every month from Sep 2026, due on the 20th. Earlier months aren't changed.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Add expense" }));
    await vi.waitFor(() => expect(onSave).toHaveBeenCalled());
    expect(onSave.mock.calls[0][0]).toMatchObject({ type: "monthly", item: { name: "Electricity", amount: 9000, startMonth: "2026-09", day: 20 } });
  });

  it("a what-if goes in the month you pick", async () => {
    const onSave = vi.fn();
    render(<NewExpenseModal plan={plan} monthKey="2026-08" initialType="maybe" onSave={onSave} onClose={() => {}} />);
    fireEvent.change(screen.getByLabelText("What for"), { target: { value: "Phone" } });
    fireEvent.change(screen.getByLabelText("Amount"), { target: { value: "90000" } });
    fireEvent.change(screen.getByLabelText("Month"), { target: { value: "2026-10" } });
    fireEvent.click(screen.getByRole("button", { name: "Try it" }));
    await vi.waitFor(() => expect(onSave).toHaveBeenCalled());
    expect(onSave.mock.calls[0][0]).toMatchObject({ type: "maybe", monthKey: "2026-10", item: { name: "Phone", amount: 90000 } });
  });
});

describe("budgets paid from several accounts", () => {
  const multi = {
    ...plan, wallets: [{ id: "w1", name: "Daily cash", from: "b1", amount: 0 }],
    templates: [{ id: "e", name: "Electricity", amount: 12000, via: { kind: "cash", id: "w1" }, flow: "out", budget: true, also: [{ kind: "card", id: "c1" }] }],
  };

  it("a new budget saves the other accounts it's paid with", async () => {
    const onSave = vi.fn();
    render(<NewExpenseModal plan={multi} monthKey="2026-08" monthlyOnly onSave={onSave} onClose={() => {}} />);
    expect(screen.queryByRole("radio", { name: /Installment/ })).toBeNull(); // only a budget here
    fireEvent.change(screen.getByLabelText("What for"), { target: { value: "Fuel" } });
    fireEvent.change(screen.getByLabelText("Budget each month"), { target: { value: "15000" } });
    fireEvent.change(screen.getByLabelText("Mainly paid with"), { target: { value: "cash|w1" } });
    fireEvent.click(screen.getByRole("button", { name: /Visa/ }));
    expect(screen.getByRole("button", { name: /Visa/ }).getAttribute("aria-pressed")).toBe("true");
    expect(screen.queryByRole("button", { name: /Daily cash/ })).toBeNull(); // its own account isn't offered again
    fireEvent.click(screen.getByRole("button", { name: "Add budget" }));
    await vi.waitFor(() => expect(onSave).toHaveBeenCalled());
    expect(onSave.mock.calls[0][0].item).toMatchObject({ name: "Fuel", budget: true, via: { kind: "cash", id: "w1" }, also: [{ kind: "card", id: "c1" }] });
  });

  it("the Budgets page can add a bill paid at once too", async () => {
    const onSave = vi.fn();
    render(<NewExpenseModal plan={multi} monthKey="2026-08" monthlyOnly onSave={onSave} onClose={() => {}} />);
    fireEvent.change(screen.getByLabelText("How it's paid"), { target: { value: "one" } });
    expect(screen.getByRole("heading", { name: "New bill" })).toBeTruthy();
    fireEvent.change(screen.getByLabelText("What for"), { target: { value: "Rent" } });
    fireEvent.change(screen.getByLabelText("Amount each month"), { target: { value: "50000" } });
    fireEvent.change(screen.getByLabelText("Pay with"), { target: { value: "bank|b1" } });
    fireEvent.change(screen.getByLabelText("Due day"), { target: { value: "5" } });
    fireEvent.click(screen.getByRole("button", { name: "Add bill" }));
    await vi.waitFor(() => expect(onSave).toHaveBeenCalled());
    expect(onSave.mock.calls[0][0].item).toMatchObject({ name: "Rent", amount: 50000, via: { kind: "bank", id: "b1" }, day: 5 });
    expect(onSave.mock.calls[0][0].item).not.toHaveProperty("budget");
  });

  it("recording a payment offers the budget's accounts first", () => {
    render(<RecordPaymentModal plan={multi} monthKey="2026-08" onSave={() => {}} onClose={() => {}} />);
    fireEvent.change(screen.getByLabelText("Date"), { target: { value: "2026-08-05" } });
    const box = screen.getByRole("combobox", { name: "What for" });
    fireEvent.change(box, { target: { value: "elec" } });
    fireEvent.keyDown(box, { key: "Enter" });
    const first = screen.getByLabelText("Paid with").querySelector("optgroup");
    expect(first.label).toBe("For Electricity");
    expect([...first.querySelectorAll("option")].map((o) => o.value)).toEqual(["cash|w1", "card|c1"]);
  });
});

describe("a budget's card payment", () => {
  /* Visa has its statement on the 20th; Fuel is a budget set aside on it */
  const carded = {
    ...plan, cards: [{ id: "c1", name: "Visa", bank: "b1", statementDay: 20 }],
    templates: [{ id: "f", name: "Fuel", amount: 15000, via: { kind: "card", id: "c1" }, flow: "out", budget: true }],
    months: { "2026-08": blankMonth(), "2026-09": blankMonth() },
  };

  it("is in the budget's month whatever its date, and goes on that month's statement", async () => {
    const onSave = vi.fn();
    const line = { key: "t:f", label: "Fuel", kind: "card", id: "c1", budget: true, plan: 15000, paid: 0, remaining: 15000, flow: "out", origin: "recurring" };
    render(<RecordPaymentModal plan={carded} monthKey="2026-08" fixedLine={line} onSave={onSave} onClose={() => {}} />);
    expect(screen.queryByLabelText("Month")).toBeNull(); // paying this line: its month is set
    fireEvent.change(screen.getByLabelText(/Amount paid/), { target: { value: "4000" } });
    fireEvent.change(screen.getByLabelText("Date"), { target: { value: "2026-08-25" } }); // after the Aug statement's day, still Aug
    expect(screen.getByText("Goes on the card's Aug statement.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Add payment" }));
    await vi.waitFor(() => expect(onSave).toHaveBeenCalled());
    expect(onSave.mock.calls[0][0]).toMatchObject({ type: "pay", monthKey: "2026-08", payment: { amount: 4000, date: "2026-08-25" } });
  });
});

describe("a monthly expense paid however you choose", () => {
  /* Fuel has no method: last month it was paid in cash. */
  const choosy = {
    ...plan, active: "2026-09", start: "2026-08",
    wallets: [{ id: "w1", name: "Cash", from: "b1", amount: 0 }],
    templates: [...plan.templates, { id: "t2", name: "Fuel", amount: 8000, flow: "out" }],
    months: { "2026-08": { ...blankMonth(), ov: { "t:t2": { done: true, actual: 7800, via: { kind: "cash", id: "w1" } } } }, "2026-09": blankMonth() },
  };

  it("can be set up with “Choose when paying”, and is saved with no method", async () => {
    const onSave = vi.fn();
    render(<NewExpenseModal plan={plan} monthKey="2026-08" onSave={onSave} onClose={() => {}} />);
    fireEvent.change(screen.getByLabelText("What for"), { target: { value: "Fuel" } });
    fireEvent.change(screen.getByLabelText("Amount each month"), { target: { value: "8000" } });
    fireEvent.change(screen.getByLabelText("Pay with"), { target: { value: "any" } });
    expect(screen.getByText(/isn't taken from any account until you pay it/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Add expense" }));
    await vi.waitFor(() => expect(onSave).toHaveBeenCalled());
    const { item } = onSave.mock.calls[0][0];
    expect(item).toMatchObject({ name: "Fuel", amount: 8000, flow: "out" });
    expect(item).not.toHaveProperty("via");
  });

  it("works for a new budget too", async () => {
    const onSave = vi.fn();
    render(<NewExpenseModal plan={plan} monthKey="2026-08" monthlyOnly onSave={onSave} onClose={() => {}} />);
    fireEvent.change(screen.getByLabelText("What for"), { target: { value: "Groceries" } });
    fireEvent.change(screen.getByLabelText("Budget each month"), { target: { value: "40000" } });
    fireEvent.change(screen.getByLabelText("Mainly paid with"), { target: { value: "any" } });
    fireEvent.click(screen.getByRole("button", { name: "Add budget" }));
    await vi.waitFor(() => expect(onSave).toHaveBeenCalled());
    expect(onSave.mock.calls[0][0].item).toMatchObject({ name: "Groceries", amount: 40000, budget: true });
    expect(onSave.mock.calls[0][0].item).not.toHaveProperty("via");
  });

  it("isn't offered for installments or what-ifs", () => {
    render(<NewExpenseModal plan={plan} monthKey="2026-08" initialType="maybe" onSave={() => {}} onClose={() => {}} />);
    expect(screen.queryByRole("option", { name: "Choose when paying" })).toBeNull();
  });

  it("when ticked off, starts on how it was paid last time, with recent ways first", () => {
    const fuel = { key: "t:t2", label: "Fuel", kind: null, id: null, choose: true, flow: "out", origin: "recurring", plan: 8000, remaining: 8000, done: false };
    render(<RecordPaymentModal plan={choosy} monthKey="2026-09" fixedLine={fuel} onSave={() => {}} onClose={() => {}} />);
    const via = screen.getByLabelText("Paid with");
    expect(via.value).toBe("cash|w1");
    expect(via.querySelector('optgroup[label="Recently used"]').textContent).toContain("Cash");
  });

  it("with no history yet, waits for you to pick", () => {
    const fuel = { key: "t:t2", label: "Fuel", kind: null, id: null, choose: true, flow: "out", origin: "recurring", plan: 8000, remaining: 8000, done: false };
    render(<RecordPaymentModal plan={plan} monthKey="2026-08" fixedLine={fuel} onSave={() => {}} onClose={() => {}} />);
    expect(screen.getByLabelText("Paid with").value).toBe("");
  });
});

describe("RecurringModal — paid however you choose", () => {
  const fuel = { id: "t2", name: "Fuel", amount: 8000, flow: "out", active: true };

  it("shows it as “Choose when paying” and keeps it that way", async () => {
    const onSave = vi.fn();
    render(<RecurringModal plan={plan} item={fuel} onSave={onSave} onClose={() => {}} />);
    expect(screen.getByLabelText("Pay with").value).toBe("any");
    fireEvent.change(screen.getByLabelText("Amount each month"), { target: { value: "9000" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await vi.waitFor(() => expect(onSave).toHaveBeenCalled());
    expect(onSave.mock.calls[0][0]).toMatchObject({ id: "t2", amount: 9000 });
    expect(onSave.mock.calls[0][0]).not.toHaveProperty("via");
  });

  it("can be a budget too — with no other accounts to list, since any will do", async () => {
    const onSave = vi.fn();
    render(<RecurringModal plan={plan} item={fuel} onSave={onSave} onClose={() => {}} />);
    fireEvent.change(screen.getByLabelText("How it's paid"), { target: { value: "budget" } });
    expect(screen.queryByText(/Also paid with/i)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await vi.waitFor(() => expect(onSave).toHaveBeenCalled());
    expect(onSave.mock.calls[0][0]).toMatchObject({ id: "t2", budget: true });
    expect(onSave.mock.calls[0][0]).not.toHaveProperty("via");
    expect(onSave.mock.calls[0][0]).not.toHaveProperty("also");
  });

  it("asks for an account for money coming in", async () => {
    const onSave = vi.fn();
    render(<RecurringModal plan={plan} item={fuel} onSave={onSave} onClose={() => {}} />);
    fireEvent.change(screen.getByLabelText("Kind"), { target: { value: "in" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText(/only monthly expenses can be paid however you choose/)).toBeTruthy();
    expect(onSave).not.toHaveBeenCalled();
  });
});
