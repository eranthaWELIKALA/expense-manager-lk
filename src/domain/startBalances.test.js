import { describe, expect, it } from "vitest";
import {
  addOneOff, blankMonth, computeMonth, markStartChecked, needsStartCheck, normalizePlan, rollInto, setStartBalances, startBalances,
} from "./index";

const OCT = "2026-10", NOV = "2026-11", DEC = "2026-12";

/* Oct–Nov. Main starts with 10,000 and gets 5,000 salary a month; 1,000 cash is drawn from it monthly. */
const plan = () => ({
  v: 6, active: NOV, start: OCT,
  banks: [{ id: "b1", name: "Main", opening: 10000 }, { id: "b2", name: "Save", opening: 0 }],
  incomes: [{ id: "in1", name: "Job", active: true, splits: [{ bank: "b1", amount: 5000 }] }],
  wallets: [{ id: "w1", name: "Cash", from: "b1", amount: 1000 }],
  cards: [], templates: [], installments: [],
  months: { [OCT]: blankMonth(), [NOV]: blankMonth() },
});
const main = (d, mk) => computeMonth(d, mk).banks[0];

describe("starting balances", () => {
  it("start a month from what was really there, and later months carry on from it", () => {
    const d = plan();
    expect(main(d, NOV)).toMatchObject({ carried: 14000, opening: 14000 }); // 10,000 + 5,000 − 1,000 cash
    const set = setStartBalances(d, NOV, { "bank:b1": 14250.5 }); // interest the plan didn't know about
    expect(main(set, NOV)).toMatchObject({ carried: 14000, opening: 14250.5, closing: 18250.5 });
    expect(set.months[NOV].opening).toEqual({ "bank:b1": 14250.5 });
    expect(main(rollInto(set, NOV, {}), DEC).opening).toBe(18250.5);
  });

  it("stay where they were counted when the month before changes — only the correction moves", () => {
    const set = setStartBalances(plan(), NOV, { "bank:b1": 14000 });
    const later = addOneOff(set, OCT, { kind: "bank", targetId: "b1", name: "Bank charge", amount: 250, date: "2026-10-31", paid: true });
    expect(main(later, NOV)).toMatchObject({ carried: 13750, opening: 14000 });
    expect(startBalances(later, NOV)[0]).toMatchObject({ key: "bank:b1", counted: true, diff: 250 });
  });

  it("work for cash pots and the plan's first month too", () => {
    const d = setStartBalances(plan(), OCT, { "bank:b1": 9000, "cash:w1": 300 });
    expect(main(d, OCT)).toMatchObject({ carried: 10000, opening: 9000 });
    expect(computeMonth(d, OCT).wallets[0]).toMatchObject({ carried: 0, opening: 300, closing: 1300 });
  });

  it("go back to what's handed across when cleared, older corrections included; others stay as they are", () => {
    let d = rollInto(plan(), OCT, { "bank:b2": 75 }); // an older correction to Save
    d = setStartBalances(d, NOV, { "bank:b1": 15000 });
    expect(computeMonth(d, NOV).banks.map((b) => b.opening)).toEqual([15000, 75]);
    d = setStartBalances(d, NOV, { "bank:b1": null });
    expect(computeMonth(d, NOV).banks.map((b) => b.opening)).toEqual([14000, 75]);
    expect(d.months[NOV]).not.toHaveProperty("opening");
    d = setStartBalances(d, NOV, { "bank:b2": null });
    expect(computeMonth(d, NOV).banks[1].opening).toBe(0);
    expect(d.months[NOV].adjust).toEqual({});
  });

  it("keep cents and ignore accounts that don't exist", () => {
    const d = setStartBalances(plan(), NOV, { "bank:b1": 0.1 + 0.2, "bank:gone": 5 });
    expect(d.months[NOV].opening).toEqual({ "bank:b1": 0.3 });
  });
});

describe("the reminder to check them", () => {
  it("shows for a started month until its balances are checked or set", () => {
    const d = plan();
    expect(needsStartCheck(d, NOV)).toBe(true);
    expect(needsStartCheck(d, DEC)).toBe(false); // not started
    expect(needsStartCheck(markStartChecked(d, NOV), NOV)).toBe(false);
    expect(needsStartCheck(setStartBalances(d, NOV, {}), NOV)).toBe(false); // saved with nothing different
    expect(needsStartCheck(rollInto(d, NOV, { "bank:b1": 10 }), DEC)).toBe(false); // an older correction counts
  });
});

describe("saved plans", () => {
  it("keep starting balances and the checked mark, and drop anything malformed", () => {
    const raw = plan();
    raw.months[NOV] = { ...blankMonth(), opening: { "bank:b1": 14250, "cash:w1": "lots", "card:c1": 5, junk: 1 }, checked: true };
    raw.months[OCT] = { ...blankMonth(), opening: "no", checked: "yes" };
    const d = normalizePlan(raw);
    expect(d.months[NOV]).toMatchObject({ opening: { "bank:b1": 14250 }, checked: true });
    expect(d.months[OCT]).not.toHaveProperty("opening");
    expect(d.months[OCT]).not.toHaveProperty("checked");
    expect(main(d, NOV).opening).toBe(14250);
  });
});
