// @vitest-environment jsdom
import React, { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { blankMonth, moveItem } from "../../domain";
import { BankModal, CardModal } from "./itemModals";
import { ItemList } from "./ItemList";

afterEach(cleanup);

/* Main and its card are Asha's; Joint names nobody; Ravi's card is billed to Main. */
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
const editor = { canEdit: true, openAdd: () => {}, openEdit: () => {}, move: () => {} };
const names = () => [...document.querySelectorAll(".srow-main b")].map((b) => b.textContent);
const groups = () => [...document.querySelectorAll(".slist-g")].map((g) => g.textContent);

/** The list as Setup shows it, with each move saved into the plan. */
function Setup({ coll, initial = plan }) {
  const [d, setD] = useState(initial);
  const ed = { ...editor, move: (c, id, to) => setD((p) => moveItem(p, c, id, to)) };
  return <ItemList plan={d} coll={coll} title="Bank accounts" editor={ed} />;
}

describe("Reorder", () => {
  it("moves a row with its arrows, keeping focus on it, and lists it in that order after", () => {
    render(<Setup coll="banks" />);
    expect(screen.getByLabelText("Sort").value).toBe("order"); // your order, to start with
    fireEvent.click(screen.getByRole("button", { name: "Reorder" }));
    expect(names()).toEqual(["Main", "Joint", "Ravi's bank"]);
    expect(screen.getByRole("button", { name: "Move Main up" }).disabled).toBe(true);
    expect(screen.queryByRole("button", { name: /Add bank/ })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Move Ravi's bank up" }));
    expect(names()).toEqual(["Main", "Ravi's bank", "Joint"]);
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Move Ravi's bank up" }));
    fireEvent.click(screen.getByRole("button", { name: "Move Ravi's bank up" }));
    expect(names()).toEqual(["Ravi's bank", "Main", "Joint"]);
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Move Ravi's bank down" })); // at the top: its other arrow
    expect(screen.getByRole("status").textContent).toBe("Ravi's bank moved to 1 of 3.");

    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    expect(names()).toEqual(["Ravi's bank", "Main", "Joint"]);
  });

  it("moves a row by dragging it onto another", () => {
    render(<Setup coll="cards" />);
    fireEvent.click(screen.getByRole("button", { name: "Reorder" }));
    const row = (name) => screen.getByText(name, { selector: ".sord-row b" }).closest("li");
    const dataTransfer = { setData: () => {}, effectAllowed: "" };
    fireEvent.dragStart(row("Joint card"), { dataTransfer });
    fireEvent.dragOver(row("Main Visa"), { dataTransfer }); // over its top half: before it
    fireEvent.drop(row("Main Visa"), { dataTransfer });
    expect(names()).toEqual(["Joint card", "Main Visa", "Ravi's card"]);
  });

  it("isn't offered to viewers, or for a list of one", () => {
    render(<ItemList plan={plan} coll="banks" title="Bank accounts" editor={{ ...editor, canEdit: false }} />);
    expect(screen.queryByRole("button", { name: "Reorder" })).toBeNull();
    cleanup();
    render(<ItemList plan={plan} coll="wallets" title="Cash" editor={editor} />);
    expect(screen.queryByRole("button", { name: "Reorder" })).toBeNull();
  });
});

describe("Setup lists of accounts", () => {
  it("can be listed by bank or by holder", () => {
    render(<ItemList plan={plan} coll="cards" title="Cards" editor={editor} />);
    fireEvent.change(screen.getByLabelText("Sort"), { target: { value: "bank" } });
    expect(groups()).toEqual(["Billed to Main", "Billed to Joint"]);
    expect(names()).toEqual(["Main Visa", "Ravi's card", "Joint card"]);
    fireEvent.change(screen.getByLabelText("Sort"), { target: { value: "holder" } });
    expect(groups()).toEqual(["Asha", "Ravi", "No holder"]);
    fireEvent.change(screen.getByLabelText("Sort"), { target: { value: "order" } });
    expect(groups()).toEqual([]);
  });

  it("say whose each account is", () => {
    render(<ItemList plan={plan} coll="banks" title="Bank accounts" editor={editor} />);
    expect(screen.getByText("Asha · Bank account")).toBeTruthy();
    expect(screen.getAllByText("Bank account")).toHaveLength(1); // Joint names nobody
  });

  it("only offer By holder once someone's named", () => {
    const nobody = { ...plan, banks: plan.banks.map(({ holder: _h, ...b }) => b), cards: plan.cards.map(({ holder: _h, ...c }) => c) };
    render(<ItemList plan={nobody} coll="cards" title="Cards" editor={editor} />);
    const sorts = [...screen.getByLabelText("Sort").options].map((o) => o.value);
    expect(sorts).toContain("bank");
    expect(sorts).not.toContain("holder");
  });
});

describe("Account holder", () => {
  it("a card is its bank's holder's unless it names its own", async () => {
    const onSave = vi.fn();
    render(<CardModal plan={plan} item={plan.cards[0]} onSave={onSave} onClose={() => {}} />);
    const holder = screen.getByLabelText("Account holder");
    expect(holder.value).toBe("");
    expect(holder.placeholder).toBe("Asha");
    expect(screen.getByText(/holder of the bank that pays the bill \(Asha\)/)).toBeTruthy();
    expect([...document.querySelectorAll("datalist option")].map((o) => o.value)).toEqual(["Asha", "Ravi"]); // spelled the same each time
    fireEvent.change(holder, { target: { value: "  Ravi " } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await vi.waitFor(() => expect(onSave).toHaveBeenCalled());
    expect(onSave.mock.calls[0][0]).toMatchObject({ id: "c1", holder: "Ravi" });
  });

  it("is removed when cleared", async () => {
    const onSave = vi.fn();
    render(<BankModal plan={plan} item={plan.banks[0]} onSave={onSave} onClose={() => {}} />);
    expect(screen.getByLabelText("Account holder").value).toBe("Asha");
    fireEvent.change(screen.getByLabelText("Account holder"), { target: { value: " " } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await vi.waitFor(() => expect(onSave).toHaveBeenCalled());
    expect("holder" in onSave.mock.calls[0][0]).toBe(false);
  });
});
