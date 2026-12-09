// @vitest-environment jsdom
import React from "react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { blankMonth, computeMonth, moveItem } from "../../domain";
import { AccountList } from "./AccountList";
import { monthAccounts } from "./accounts";

beforeEach(() => localStorage.clear());
afterEach(cleanup);

/* Main and its cash and card are Asha's; Ravi holds his own bank and a card billed to Main; Joint names nobody. */
const plan = {
  v: 6, active: "2026-12", start: "2026-12",
  banks: [
    { id: "b1", name: "Main", opening: 0, holder: "Asha" },
    { id: "b2", name: "Joint", opening: 0 },
    { id: "b3", name: "Ravi's bank", opening: 0, holder: "Ravi" },
  ],
  wallets: [{ id: "w1", name: "Daily cash", banks: ["b1"], from: "b1", amount: 0 }],
  cards: [
    { id: "c1", name: "Main Visa", bank: "b1" },
    { id: "c2", name: "Ravi's card", bank: "b1", holder: "Ravi" },
    { id: "c3", name: "Joint card", bank: "b2" },
  ],
  incomes: [], templates: [], installments: [],
  months: { "2026-12": blankMonth() },
};
const show = (d = plan) => render(
  <AccountList plan={d} accounts={monthAccounts(d, computeMonth(d, "2026-12"), "2026-12")} selected="open" onSelect={() => {}} openCount={0} />,
);
const heads = () => [...document.querySelectorAll(".accs-h span:first-child")].map((s) => s.textContent);
const names = () => [...document.querySelectorAll(".accs-grp .acc-main b")].map((b) => b.textContent);

describe("The Month page's accounts", () => {
  it("are grouped by type to start with", () => {
    show();
    expect(heads()).toEqual(["Banks · 3", "Cash · 1", "Cards · 3"]);
  });

  it("can be grouped by bank or by holder, and the choice is remembered", () => {
    show();
    fireEvent.change(screen.getByLabelText("Group by"), { target: { value: "bank" } });
    expect(heads()).toEqual(["Main · 4", "Joint · 2", "Ravi's bank · 1"]);
    fireEvent.change(screen.getByLabelText("Group by"), { target: { value: "holder" } });
    expect(heads()).toEqual(["Asha · 3", "Ravi · 2", "No holder · 2"]);
    expect(names()).toEqual(["Main", "Daily cash", "Main Visa", "Ravi's card", "Ravi's bank", "Joint", "Joint card"]);
    cleanup();
    show();
    expect(screen.getByLabelText("Group by").value).toBe("holder");
  });

  it("follow the order chosen in Setup", () => {
    show(moveItem(moveItem(plan, "banks", "b2", 0), "cards", "c3", 0));
    expect(names()).toEqual(["Joint", "Main", "Ravi's bank", "Daily cash", "Joint card", "Main Visa", "Ravi's card"]);
  });

  it("go back to by type when nobody's named any more", () => {
    localStorage.setItem("mmp-accounts-by", "holder");
    const nobody = { ...plan, banks: plan.banks.map(({ holder: _h, ...b }) => b), cards: plan.cards.map(({ holder: _h, ...c }) => c) };
    show(nobody);
    expect(heads()[0]).toBe("Banks · 3");
    expect([...screen.getByLabelText("Group by").options].map((o) => o.value)).toEqual(["type", "bank"]);
  });
});
