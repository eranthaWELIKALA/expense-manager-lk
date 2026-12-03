import { useState } from "react";
import { listView } from "../lib/listView";

/**
 * Search, sort and pages for a list on screen (see lib/listView). `sorts`: [{value, label, compare?}],
 * the first is the default. The page goes back to the first whenever the search, the sort or `reset`
 * (e.g. the tab or filter) changes.
 * Returns the page ({rows, all, total, count, page, pages, from, to}) with {query, setQuery, sort,
 * setSort, sorts, sortBy, setPage, show(predicate)}; show() jumps to the page an item is on.
 */
export function useListView(items, { text, sorts = [], pageSize = 10, reset = "" } = {}) {
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState(sorts[0] ? sorts[0].value : "");
  const [paging, setPaging] = useState({ key: null, page: 1 });
  const sortBy = sorts.find((s) => s.value === sort) || sorts[0] || null;
  const key = JSON.stringify([reset, query, sortBy && sortBy.value]);
  const page = paging.key === key ? paging.page : 1;
  const view = listView(items, { query, text, compare: sortBy && sortBy.compare, page, pageSize });
  const setPage = (p) => setPaging({ key, page: p });
  /** Jump to the page with the first item `pred` picks out (clearing a search that hides it). */
  const show = (pred) => {
    let at = view.all.findIndex(pred), k = key;
    if (at < 0 && query) {
      at = listView(items, { text, compare: sortBy && sortBy.compare, pageSize: items.length || 1 }).all.findIndex(pred);
      k = JSON.stringify([reset, "", sortBy && sortBy.value]);
      setQuery("");
    }
    if (at >= 0) setPaging({ key: k, page: Math.floor(at / pageSize) + 1 });
    return at >= 0;
  };
  return { ...view, query, setQuery, sort: sortBy ? sortBy.value : "", setSort, sorts, sortBy, setPage, show };
}

/**
 * A list split into tabs (`groups`: [{value, label, rows}], empty ones left out), each with its own
 * filters (`filters`: tab → [{value, label, test}]), search, sort and pages (useListView).
 * Returns {tabs (for <Tabs>), tab, setTab, filters (this tab's), status, setStatus, rows (this tab's
 * before filtering), list}. `initial`: the tab to open on.
 */
export function useTabbedList(groups, { initial = null, filters = {}, text, sorts, pageSize = 10, reset = "" } = {}) {
  const shown = groups.filter((g) => g.rows.length);
  const [picked, setPicked] = useState(initial);
  const [status, setStatus] = useState("all");
  const group = shown.find((g) => g.value === picked) || shown[0] || { value: "", rows: [] };
  const fs = filters[group.value] || [];
  const f = fs.find((x) => x.value === status);
  const list = useListView(f ? group.rows.filter(f.test) : group.rows, { text, sorts, pageSize, reset: [reset, group.value, f ? f.value : "all"].join("|") });
  return {
    tabs: shown.map((g) => ({ value: g.value, label: g.label, count: g.rows.length })),
    tab: group.value, setTab: (t) => { setPicked(t); setStatus("all"); },
    filters: fs, status: f ? f.value : "all", setStatus, rows: group.rows, list,
  };
}
