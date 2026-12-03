import { describe, expect, it } from "vitest";
import { byNumberAsc, byNumberDesc, byText, listView, matches } from "./listView";
import { pageList } from "../components/ui/ListControls";

const items = Array.from({ length: 23 }, (_, i) => ({ name: "Item " + (i + 1), amount: (i * 7) % 10, day: i % 3 ? i : null }));

describe("listView", () => {
  it("matches every word of the search, in any case and order", () => {
    expect(matches("Electricity bill · Main", "main ELEC")).toBe(true);
    expect(matches("Electricity bill · Main", "main water")).toBe(false);
    expect(matches("anything", "  ")).toBe(true);
    expect(matches("Rent · Main current", "rent")).toBe(true);
    expect(matches("Mobile · Main current", "rent")).toBe(false); // not in the middle of a word
    expect(matches("Rent 80,000.00", "80,000")).toBe(true);
  });

  it("pages what matches, and keeps the page within the pages there are", () => {
    expect(listView(items, { pageSize: 10 })).toMatchObject({ total: 23, count: 23, pages: 3, page: 1, from: 1, to: 10 });
    expect(listView(items, { pageSize: 10, page: 3 }).rows.map((x) => x.name)).toEqual(["Item 21", "Item 22", "Item 23"]);
    expect(listView(items, { pageSize: 10, page: 9 })).toMatchObject({ page: 3, from: 21, to: 23 });
    expect(listView(items, { query: "item 2", pageSize: 10 })).toMatchObject({ total: 5, count: 23, pages: 1 }); // 2, 20–23
    expect(listView([], { pageSize: 10 })).toMatchObject({ rows: [], total: 0, pages: 1, page: 1, from: 0, to: 0 });
  });

  it("sorts without changing the list, keeping ties in their order", () => {
    const sorted = listView(items, { compare: byText((x) => x.name), pageSize: 3 }).rows.map((x) => x.name);
    expect(sorted).toEqual(["Item 1", "Item 2", "Item 3"]); // natural order: 2 before 10
    const high = listView(items, { compare: byNumberDesc((x) => x.amount), pageSize: 100 }).all.map((x) => x.amount);
    expect(high).toEqual([...high].sort((a, b) => b - a));
    const due = listView(items, { compare: byNumberAsc((x) => x.day), pageSize: 100 }).all;
    expect(due.slice(-8).every((x) => x.day === null)).toBe(true); // undated last
    expect(items[0].name).toBe("Item 1");
  });
});

describe("pageList", () => {
  it("shows the first, last and nearby pages, with gaps", () => {
    expect(pageList(1, 1)).toEqual([1]);
    expect(pageList(1, 4)).toEqual([1, 2, 3, 4]);
    expect(pageList(5, 10)).toEqual([1, "…", 4, 5, 6, "…", 10]);
    expect(pageList(10, 10)).toEqual([1, "…", 9, 10]);
  });
});
