// @vitest-environment jsdom
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { blankMonth } from "../../domain";
import { WalletModal } from "./itemModals";
import { TransferModal } from "./TransferModal";

afterEach(cleanup);

/* Daily cash is taken out of HNB or Sampath; Petty cash out of BOC. */
const plan = {
  v: 6, active: "2026-12", start: "2026-12",
  banks: [{ id: "boc", name: "BOC", opening: 0 }, { id: "hnb", name: "HNB", opening: 0 }, { id: "smp", name: "Sampath", opening: 0 }],
  incomes: [], cards: [], templates: [], installments: [],
  wallets: [
    { id: "w1", name: "Daily cash", banks: ["hnb", "smp"], from: "hnb", amount: 0 },
    { id: "w2", name: "Petty cash", banks: ["boc"], from: "boc", amount: 0 },
  ],
  months: { "2026-12": blankMonth() },
};
const chip = (name) => screen.getByRole("button", { name: new RegExp(name) });

describe("WalletModal", () => {
  it("picks every bank the cash is taken out of, in the order picked", async () => {
    const onSave = vi.fn();
    render(<WalletModal plan={plan} startMonth="2026-12" onSave={onSave} onClose={() => {}} />);
    expect(chip("BOC").getAttribute("aria-pressed")).toBe("true"); // the first bank to start with
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Travel cash" } });
    fireEvent.click(chip("BOC"));
    fireEvent.click(chip("Sampath"));
    fireEvent.click(chip("HNB"));
    expect(screen.queryByLabelText(/Withdraw each month/)).toBeNull(); // no planned withdrawal
    fireEvent.click(screen.getByRole("button", { name: "Add cash pot" }));
    await vi.waitFor(() => expect(onSave).toHaveBeenCalled());
    expect(onSave.mock.calls[0][0]).toMatchObject({ name: "Travel cash", banks: ["smp", "hnb"], from: "smp", amount: 0 });
  });

  it("needs at least one bank", async () => {
    const onSave = vi.fn();
    render(<WalletModal plan={plan} item={plan.wallets[1]} startMonth="2026-12" onSave={onSave} onClose={() => {}} />);
    fireEvent.click(chip("BOC"));
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("Pick at least one bank.")).toBeTruthy();
    expect(onSave).not.toHaveBeenCalled();
  });

  it("stops an older pot's planned withdrawal unless you untick it", async () => {
    const onSave = vi.fn();
    const old = { id: "w3", name: "Cash", banks: ["boc"], from: "boc", amount: 30000 };
    render(<WalletModal plan={plan} item={old} startMonth="2026-12" onSave={onSave} onClose={() => {}} />);
    const stop = screen.getByRole("checkbox", { name: /Stop the planned withdrawal from Dec 2026/ });
    expect(stop.checked).toBe(true);
    expect(screen.getByText(/30,000\.00 was planned to come out of BOC every month/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await vi.waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    expect(onSave.mock.calls[0][1]).toEqual({ stop: true });
    cleanup();
    render(<WalletModal plan={plan} item={old} startMonth="2026-12" onSave={onSave} onClose={() => {}} />);
    fireEvent.click(screen.getByRole("checkbox", { name: /Stop the planned withdrawal/ }));
    expect(screen.getByText("30,000.00 keeps coming out of BOC every month.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await vi.waitFor(() => expect(onSave).toHaveBeenCalledTimes(2));
    expect(onSave.mock.calls[1][1]).toEqual({ stop: false });
  });
});

describe("Get cash", () => {
  it("starts on the cash pot's first bank and offers its banks first", () => {
    render(<TransferModal plan={plan} monthKey="2026-12" onSave={() => {}} onClose={() => {}} />);
    const from = screen.getByLabelText("From bank");
    expect(from.value).toBe("bank|hnb");
    const groups = within(from).getAllByRole("group").map((g) => [g.getAttribute("label"), within(g).getAllByRole("option").map((o) => o.textContent)]);
    expect(groups).toEqual([["Daily cash is taken out of", ["HNB", "Sampath"]], ["Other banks", ["BOC"]]]);
  });

  it("moves to the other pot's bank when you pick another pot, but keeps one that's also its own", () => {
    render(<TransferModal plan={plan} monthKey="2026-12" onSave={() => {}} onClose={() => {}} />);
    fireEvent.change(screen.getByLabelText("Into cash"), { target: { value: "cash|w2" } });
    expect(screen.getByLabelText("From bank").value).toBe("bank|boc");
    fireEvent.change(screen.getByLabelText("Into cash"), { target: { value: "cash|w1" } });
    fireEvent.change(screen.getByLabelText("From bank"), { target: { value: "bank|smp" } });
    fireEvent.change(screen.getByLabelText("Into cash"), { target: { value: "cash|w2" } });
    fireEvent.change(screen.getByLabelText("Into cash"), { target: { value: "cash|w1" } });
    expect(screen.getByLabelText("From bank").value).toBe("bank|hnb"); // BOC isn't Daily cash's
  });
});
