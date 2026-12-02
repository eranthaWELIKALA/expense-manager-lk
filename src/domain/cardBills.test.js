import { describe, expect, it } from "vitest";
import {
  addOneOff, addTransfer, blankMonth, cardBills, computeMonth, lines, needsStartCheck, normalizePlan, setCardBills, setOverride,
} from "./index";

const NOV = "2026-11", DEC = "2026-12";

/* Card c1 bills Main; its statement is on the 25th, paid within 21 days — the Nov statement is due 16 Dec. */
const plan = (months = [DEC]) => ({
  v: 6, active: DEC, start: months[0],
  banks: [{ id: "b1", name: "Main", opening: 100000 }],
  incomes: [], wallets: [], templates: [], installments: [],
  cards: [{ id: "c1", name: "Visa", bank: "b1", statementDay: 25 }, { id: "c2", name: "Store card" }],
  months: Object.fromEntries(months.map((k) => [k, blankMonth()])),
});
const charge = (d, mk, amount, name = "Shop") => addOneOff(d, mk, { kind: "card", targetId: "c1", name, amount, date: mk + "-10", paid: true });
const billLine = (d, mk) => lines(d, mk).find((l) => l.key === "b:c1");
const visa = (d, mk) => computeMonth(d, mk).cards.find((c) => c.o.id === "c1");

describe("a card's bill in the plan's first month", () => {
  it("isn't known until you set it from the statement — then the bank pays it", () => {
    const d = plan();
    expect(billLine(d, DEC)).toBeUndefined();
    expect(cardBills(d, DEC).find((b) => b.o.id === "c1")).toMatchObject({ cycle: NOV, due: "2026-12-16", planned: 0, known: false, set: null });
    const set = setCardBills(d, DEC, { c1: { amount: 48250.5, note: "Nov statement, incl. interest" } });
    expect(billLine(set, DEC)).toMatchObject({ plan: 48250.5, kind: "bank", id: "b1", tag: "Nov statement · Nov statement, incl. interest · due 16th", billSet: true });
    expect(visa(set, DEC).bill).toMatchObject({ amount: 48250.5, left: 48250.5, note: "Nov statement, incl. interest", set: true });
    expect(computeMonth(set, DEC).banks[0].closing).toBe(100000 - 48250.5);
  });

  it("is what the card owed then: paying it leaves only what's charged since", () => {
    let d = setCardBills(plan(), DEC, { c1: { amount: 30000 } });
    d = charge(d, DEC, 2000);
    expect(visa(d, DEC).owed).toBe(32000);
    d = setOverride(d, DEC, "b:c1", "done", true);
    expect(visa(d, DEC)).toMatchObject({ owed: 2000, bill: { left: 0 } });
  });
});

describe("a card's bill in a later month", () => {
  it("comes from what was charged — set it from the statement to add interest, fees or what was left unpaid, with a note", () => {
    let d = charge(plan([NOV, DEC]), NOV, 1000);
    expect(billLine(d, DEC)).toMatchObject({ plan: 1000 });
    const set = setCardBills(d, DEC, { c1: { amount: 1500, note: "incl. 500 left from Oct" } });
    expect(billLine(set, DEC).plan).toBe(1500);
    expect(cardBills(set, DEC).find((b) => b.o.id === "c1")).toMatchObject({ planned: 1000, amount: 1500, known: true });
    expect(setCardBills(set, DEC, { c1: null }).months[DEC]).not.toHaveProperty("bills"); // back to the plan's figure
  });

  it("can carry just a note: the plan's figure stays and follows the charges", () => {
    let d = charge(plan([NOV, DEC]), NOV, 1000);
    d = setCardBills(d, DEC, { c1: { note: "checked against the statement" } });
    expect(billLine(d, DEC)).toMatchObject({ plan: 1000, tag: "Nov statement · checked against the statement · due 16th" });
    expect(billLine(charge(d, NOV, 200, "More"), DEC).plan).toBe(1200);
  });

  it("knows what's still unpaid of last month's bill", () => {
    let d = setCardBills(plan([NOV, DEC]), NOV, { c1: { amount: 800 } }); // the Oct statement, due in Nov
    expect(cardBills(d, DEC).find((b) => b.o.id === "c1").unpaidBefore).toBe(800);
    d = setOverride(d, NOV, "b:c1", "done", true);
    expect(cardBills(d, DEC).find((b) => b.o.id === "c1").unpaidBefore).toBe(0);
  });
});

describe("a card with no bank", () => {
  it("keeps the bill on the card; a payment onto it settles it first", () => {
    let d = setCardBills(plan(), DEC, { c2: { amount: 5000 } });
    const store = () => computeMonth(d, DEC).cards.find((c) => c.o.id === "c2");
    expect(store().bill).toMatchObject({ amount: 5000, left: 5000 });
    d = addTransfer(d, DEC, { from: { kind: "bank", id: "b1" }, to: { kind: "card", id: "c2" }, amount: 3000, date: "2026-12-05" });
    expect(store().bill).toMatchObject({ left: 2000 });
    expect(store().owed).toBe(2000);
  });
});

describe("storing them", () => {
  it("keeps amounts to the cent and notes trimmed; drops what's malformed", () => {
    const d = setCardBills(plan(), DEC, { c1: { amount: 0.1 + 0.2, note: "  fee  " }, c2: { amount: -5 } });
    expect(d.months[DEC].bills).toEqual({ c1: { amount: 0.3, note: "fee" } });
    const raw = plan();
    raw.months[DEC] = { ...blankMonth(), bills: { c1: { amount: 100, note: "x".repeat(200) }, c2: "no", c3: { amount: "lots" } } };
    expect(normalizePlan(raw).months[DEC].bills).toEqual({ c1: { amount: 100, note: "x".repeat(120) } });
  });

  it("count as having looked at the month's start", () => {
    expect(needsStartCheck(plan(), DEC)).toBe(true);
    expect(needsStartCheck(setCardBills(plan(), DEC, { c1: { amount: 10 } }), DEC)).toBe(false);
  });
});
