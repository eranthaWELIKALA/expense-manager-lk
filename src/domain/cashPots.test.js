import { describe, expect, it } from "vitest";
import {
  addTransfer, blankMonth, computeMonth, lines, markPaid, normalizePlan, removeItem, removeLine, samplePlan, saveWallet, stopWithdrawals,
  usageOf, walletBanks,
} from "./index";

const OCT = "2026-10", NOV = "2026-11", DEC = "2026-12";
/* Daily cash is filled from BOC or HNB. */
const plan = (wallet = {}) => ({
  v: 6, active: DEC, start: OCT,
  banks: [{ id: "boc", name: "BOC", opening: 100000 }, { id: "hnb", name: "HNB", opening: 50000 }],
  incomes: [], cards: [], templates: [], installments: [],
  wallets: [{ id: "w1", name: "Daily cash", banks: ["boc", "hnb"], from: "boc", amount: 0, ...wallet }],
  months: { [OCT]: blankMonth(), [NOV]: blankMonth(), [DEC]: blankMonth() },
});
const keys = (d, mk) => lines(d, mk).map((l) => l.key);
const cash = (d, mk) => computeMonth(d, mk).wallets[0].closing;
const bank = (d, mk, i = 0) => computeMonth(d, mk).banks[i].closing;

describe("a cash pot with no planned withdrawal", () => {
  it("has no withdrawal lines: it's filled with Get cash, from any of its banks", () => {
    let d = plan();
    expect(keys(d, DEC).filter((k) => /^wi?:/.test(k))).toEqual([]);
    d = addTransfer(d, DEC, { from: { kind: "bank", id: "hnb" }, to: { kind: "cash", id: "w1" }, amount: 12000, date: "2026-12-03" });
    expect(cash(d, DEC)).toBe(12000);
    expect(bank(d, DEC, 1)).toBe(38000);
  });
});

describe("a planned withdrawal (older plans)", () => {
  const legacy = () => plan({ banks: ["boc"], amount: 30000 });

  it("comes out of the bank and into the cash pot every month", () => {
    expect(cash(legacy(), OCT)).toBe(30000);
    expect(bank(legacy(), OCT)).toBe(70000);
  });

  it("can be taken out of a month from either side, and then neither side has it", () => {
    for (const key of ["w:w1", "wi:w1"]) {
      const d = removeLine(legacy(), NOV, key);
      expect(keys(d, NOV).filter((k) => /^wi?:/.test(k))).toEqual([]);
      expect(cash(d, NOV)).toBe(30000); // October's cash, nothing more
      expect(bank(d, NOV)).toBe(70000);
      expect(keys(d, DEC)).toContain("w:w1"); // other months keep it
    }
  });

  it("stops from a month on: earlier months keep theirs, and one already ticked off stays as cash taken out", () => {
    let d = markPaid(legacy(), DEC, "w:w1", { actual: 25000, date: "2026-12-02" });
    d = stopWithdrawals(d, "w1", DEC);
    expect(d.wallets[0]).toMatchObject({ amount: 0, past: [{ until: NOV, amount: 30000, from: "boc" }] });
    expect(keys(d, NOV)).toContain("w:w1");
    expect(keys(d, DEC).filter((k) => /^wi?:/.test(k))).toEqual([]);
    expect(d.months[DEC].transfers).toEqual([expect.objectContaining({ from: { kind: "bank", id: "boc" }, to: { kind: "cash", id: "w1" }, amount: 25000, date: "2026-12-02" })]);
    expect(cash(d, DEC)).toBe(85000); // 30,000 in Oct and Nov, 25,000 taken out in Dec
    expect(bank(d, DEC)).toBe(15000);
  });

  it("stopped, drops a month's withdrawal that wasn't ticked off", () => {
    const d = stopWithdrawals(legacy(), "w1", NOV);
    expect(cash(d, DEC)).toBe(30000);
    expect(d.months[NOV].transfers).toEqual([]);
  });
});

describe("saving a cash pot", () => {
  it("keeps a planned withdrawal unless told to stop it", () => {
    const d = plan({ banks: ["boc"], amount: 30000 });
    const edited = { ...d.wallets[0], name: "Cash", banks: ["hnb", "boc"] };
    expect(saveWallet(d, edited, DEC).wallets[0]).toMatchObject({ name: "Cash", banks: ["hnb", "boc"], from: "hnb", amount: 30000 });
    const stopped = saveWallet(d, edited, DEC, { stop: true });
    expect(stopped.wallets[0]).toMatchObject({ from: "hnb", amount: 0, past: [{ until: NOV, amount: 30000, from: "boc" }] });
    expect(bank(stopped, NOV)).toBe(40000); // Oct and Nov still came out of BOC
  });

  it("adds a new one with no planned withdrawal", () => {
    const d = saveWallet(plan(), { id: "w2", name: "Petty cash", banks: ["hnb"] }, DEC);
    expect(d.wallets[1]).toEqual({ id: "w2", name: "Petty cash", banks: ["hnb"], from: "hnb", amount: 0 });
  });
});

describe("a cash pot's banks", () => {
  it("come from `from` in older plans, once each, the first being `from`", () => {
    const d = normalizePlan({ ...plan(), wallets: [{ id: "w1", name: "Cash", from: "boc", amount: 0 }, { id: "w2", name: "Two", banks: ["hnb", "hnb", 7, "boc"], from: "boc" }] });
    expect(d.wallets.map((w) => [w.banks, w.from])).toEqual([[["boc"], "boc"], [["hnb", "boc"], "hnb"]]);
  });

  it("leave out deleted banks, and each bank counts the pot as using it", () => {
    const d = plan();
    expect(usageOf(d, "banks", "hnb")).toBe(1);
    expect(walletBanks(removeItem(d, "banks", "boc"), d.wallets[0])).toEqual(["hnb"]);
  });
});

describe("the example household", () => {
  it("takes its cash out with Get cash", () => {
    const d = samplePlan(DEC);
    expect(keys(d, DEC).filter((k) => /^wi?:/.test(k))).toEqual([]);
    expect(computeMonth(d, DEC).wallets[0].closing).toBe(50000 - 33000); // less what's planned in cash
  });
});
