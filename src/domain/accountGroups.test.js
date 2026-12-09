import { describe, expect, it } from "vitest";
import { blankMonth, computeMonth, groupAccounts, groupingsFor, holderNames, holderOf, moveItem, normalizePlan } from "./index";

/* Two people's accounts: Main and its card and cash are Asha's; Joint names nobody; Ravi's card is billed to Main. */
const plan = () => ({
  v: 6, active: "2026-12", start: "2026-12",
  banks: [
    { id: "b1", name: "Main", opening: 0, holder: "Asha" },
    { id: "b2", name: "Joint", opening: 0 },
    { id: "b3", name: "Ravi's bank", opening: 0, holder: "Ravi" },
  ],
  wallets: [{ id: "w1", name: "Daily cash", banks: ["b1"], from: "b1", amount: 0 }, { id: "w2", name: "Float", banks: [], from: "", amount: 0 }],
  cards: [
    { id: "c1", name: "Main Visa", bank: "b1" },
    { id: "c2", name: "Ravi's card", bank: "b1", holder: "ravi" },
    { id: "c3", name: "Joint card", bank: "b2" },
  ],
  incomes: [], templates: [], installments: [],
  months: { "2026-12": blankMonth() },
});
const ids = (d, coll) => d[coll].map((x) => x.id);
const accounts = (d) => [
  ...d.banks.map((o) => ({ kind: "bank", o })), ...d.wallets.map((o) => ({ kind: "cash", o })), ...d.cards.map((o) => ({ kind: "card", o })),
];
const shape = (groups) => groups.map((g) => [g.label, g.items.map((a) => a.o.id)]);

describe("the user's order", () => {
  it("moves one item and keeps the rest in order", () => {
    const d = plan();
    expect(ids(moveItem(d, "banks", "b3", 0), "banks")).toEqual(["b3", "b1", "b2"]);
    expect(ids(moveItem(d, "banks", "b1", 1), "banks")).toEqual(["b2", "b1", "b3"]);
    expect(ids(moveItem(d, "cards", "c1", 99), "cards")).toEqual(["c2", "c3", "c1"]); // past the end: last
    expect(ids(moveItem(d, "cards", "c3", -4), "cards")).toEqual(["c3", "c1", "c2"]);
  });

  it("leaves the plan alone when nothing moves", () => {
    const d = plan();
    expect(moveItem(d, "banks", "b1", 0)).toBe(d);
    expect(moveItem(d, "banks", "nope", 1)).toBe(d);
  });

  it("is the order every month lists its accounts in", () => {
    const d = moveItem(moveItem(plan(), "banks", "b3", 0), "cards", "c3", 0);
    const M = computeMonth(d, "2026-12");
    expect(M.banks.map((L) => L.o.id)).toEqual(["b3", "b1", "b2"]);
    expect(M.cards.map((C) => C.o.id)).toEqual(["c3", "c1", "c2"]);
  });
});

describe("account holders", () => {
  it("are an account's own, or else its bank's", () => {
    const d = plan();
    expect(holderOf(d, "bank", d.banks[0])).toBe("Asha");
    expect(holderOf(d, "bank", d.banks[1])).toBe("");
    expect(holderOf(d, "card", d.cards[0])).toBe("Asha"); // billed to Main
    expect(holderOf(d, "card", d.cards[1])).toBe("ravi"); // its own, though Main pays it
    expect(holderOf(d, "cash", d.wallets[0])).toBe("Asha");
    expect(holderOf(d, "cash", d.wallets[1])).toBe(""); // no bank
  });

  it("are listed once each, as first spelled", () => {
    expect(holderNames(plan())).toEqual(["Asha", "Ravi"]); // Ravi's card says "ravi"
    expect(holderNames({ ...plan(), banks: [], cards: [] })).toEqual([]);
  });

  it("can only group a plan that names one", () => {
    expect(groupingsFor(plan()).map((g) => g.value)).toEqual(["type", "bank", "holder"]);
    const none = { ...plan(), banks: plan().banks.map(({ holder: _h, ...b }) => b), cards: plan().cards.map(({ holder: _h, ...c }) => c) };
    expect(groupingsFor(none).map((g) => g.value)).toEqual(["type", "bank"]);
  });

  it("are tidied when a plan is loaded, and dropped when blank", () => {
    const raw = plan();
    raw.banks[0].holder = "  Asha  ";
    raw.banks[1].holder = "   ";
    raw.cards[0].holder = 42;
    raw.wallets[0].holder = "x".repeat(200);
    const d = normalizePlan(raw);
    expect(d.banks[0].holder).toBe("Asha");
    expect("holder" in d.banks[1]).toBe(false);
    expect("holder" in d.cards[0]).toBe(false);
    expect(d.wallets[0].holder).toHaveLength(60);
  });
});

describe("grouping accounts", () => {
  it("by type: banks, cash, cards", () => {
    const d = plan();
    expect(shape(groupAccounts(d, accounts(d), "type"))).toEqual([
      ["Banks", ["b1", "b2", "b3"]], ["Cash", ["w1", "w2"]], ["Cards", ["c1", "c2", "c3"]],
    ]);
  });

  it("by bank: each bank with its cash pots and cards, then those with none", () => {
    const d = plan();
    expect(shape(groupAccounts(d, accounts(d), "bank"))).toEqual([
      ["Main", ["b1", "w1", "c1", "c2"]], ["Joint", ["b2", "c3"]], ["Ravi's bank", ["b3"]], ["No bank", ["w2"]],
    ]);
  });

  it("by holder: each holder's accounts bank by bank, then those with none", () => {
    const d = plan();
    expect(shape(groupAccounts(d, accounts(d), "holder"))).toEqual([
      ["Asha", ["b1", "w1", "c1"]], ["Ravi", ["c2", "b3"]], ["No holder", ["b2", "c3", "w2"]],
    ]);
  });

  it("follow the user's order", () => {
    const d = moveItem(plan(), "banks", "b3", 0);
    expect(groupAccounts(d, accounts(d), "bank").map((g) => g.label)).toEqual(["Ravi's bank", "Main", "Joint", "No bank"]);
    expect(groupAccounts(d, accounts(d), "holder").map((g) => g.label)).toEqual(["Ravi", "Asha", "No holder"]);
  });
});
