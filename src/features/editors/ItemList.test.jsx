// @vitest-environment jsdom
import React from "react";
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { blankMonth } from "../../domain";
import { ItemList } from "./ItemList";

afterEach(cleanup);

const B1 = { kind: "bank", id: "b1" }, CASH = { kind: "cash", id: "w1" };
/* Twelve bills from Main, a budget and a move, with one bill in cash. */
const plan = {
  v: 6, active: "2026-12", start: "2026-12",
  banks: [{ id: "b1", name: "Main", opening: 0 }, { id: "b2", name: "Savings", opening: 0 }],
  wallets: [{ id: "w1", name: "Daily cash", banks: ["b1"], from: "b1", amount: 0 }],
  incomes: [], cards: [], installments: [],
  templates: [
    ...Array.from({ length: 12 }, (_, i) => ({ id: "t" + i, name: "Bill " + (i + 1), amount: 1000 * (i + 1), via: B1, flow: "out", day: 28 - i })),
    { id: "g", name: "Groceries", amount: 40000, via: B1, flow: "out", budget: true },
    { id: "v", name: "Vegetables", amount: 5000, via: CASH, flow: "out" },
    { id: "m", name: "To savings", amount: 20000, via: B1, flow: "move", to: "b2" },
  ],
  months: { "2026-12": blankMonth() },
};
const editor = { canEdit: true, openAdd: () => {}, openEdit: () => {} };
const show = () => render(<ItemList plan={plan} coll="templates" title="Every month" editor={editor} />);
const names = () => [...document.querySelectorAll(".srow-main b")].map((b) => b.textContent);

describe("Setup lists", () => {
  it("split monthly items into tabs by kind", () => {
    show();
    const tabs = screen.getAllByRole("tab").map((t) => t.textContent);
    expect(tabs).toEqual(["All15", "Bills13", "Budgets1", "Moves1"]);
    fireEvent.click(screen.getByRole("tab", { name: /Budgets/ }));
    expect(names()).toEqual(["Groceries"]);
  });

  it("show a page at a time", () => {
    show();
    expect(names()).toHaveLength(10);
    expect(screen.getByText("1–10 of 15 monthly items")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Next page" }));
    expect(names()).toHaveLength(5);
  });

  it("filter by the account they're paid with, search and sort", () => {
    show();
    fireEvent.change(screen.getByLabelText("Paid with"), { target: { value: "cash|w1" } });
    expect(names()).toEqual(["Vegetables"]);
    fireEvent.change(screen.getByLabelText("Paid with"), { target: { value: "all" } });
    fireEvent.change(screen.getByRole("searchbox", { name: "Search every month" }), { target: { value: "bill 11" } });
    expect(names()).toEqual(["Bill 11"]);
    fireEvent.change(screen.getByRole("searchbox", { name: "Search every month" }), { target: { value: "bill" } });
    fireEvent.change(screen.getByLabelText("Sort"), { target: { value: "high" } });
    expect(names().slice(0, 3)).toEqual(["Bill 12", "Bill 11", "Bill 10"]);
    fireEvent.change(screen.getByRole("searchbox", { name: "Search every month" }), { target: { value: "nothing like it" } });
    fireEvent.click(screen.getByRole("button", { name: "Clear search" }));
    expect(names()).toHaveLength(10);
  });

  it("are grouped by account to start with, and listed flat once sorted another way", () => {
    show();
    expect(within(document.querySelector(".slist")).getAllByRole("group").map((g) => g.getAttribute("aria-label"))).toEqual(["Paid from Main"]);
    fireEvent.change(screen.getByLabelText("Sort"), { target: { value: "due" } });
    expect(names().slice(0, 2)).toEqual(["Bill 12", "Bill 11"]); // due on the 17th, 18th
    expect(document.querySelector(".slist-g")).toBeNull();
  });
});
