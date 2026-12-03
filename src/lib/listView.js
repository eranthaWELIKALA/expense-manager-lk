/* Searching, sorting and paging a list on screen — Setup, Budgets, Installments, History, dialogs.
   Pure: the list itself is never changed. */

/** Lower-case words of a search box. */
export const searchWords = (query) => String(query || "").toLowerCase().split(/\s+/).filter(Boolean);

const WORD = /[^\p{L}\p{N}]+/u;
/**
 * Does `text` hold every word of `query`, each at the start of one of its words ("rent" finds
 * "Rent", not "current")? A search word with punctuation ("8,000") is looked for anywhere.
 * An empty query matches everything.
 */
export function matches(text, query) {
  const hay = String(text || "").toLowerCase();
  const words = hay.split(WORD).filter(Boolean);
  return searchWords(query).every((w) => (WORD.test(w) ? hay.includes(w) : words.some((x) => x.startsWith(w))));
}

/** Compare by a text, A–Z (natural: "Card 2" before "Card 10"). */
export const byText = (f) => (a, b) => String(f(a) || "").localeCompare(String(f(b) || ""), undefined, { numeric: true, sensitivity: "base" });
/** Compare by a number, biggest first; missing ones last. */
export const byNumberDesc = (f) => (a, b) => (Number(f(b)) || 0) - (Number(f(a)) || 0);
/** Compare by a number, smallest first; missing ones (null/undefined) last. */
export const byNumberAsc = (f) => (a, b) => {
  const x = f(a), y = f(b);
  if (x == null || y == null) return x == null ? (y == null ? 0 : 1) : -1;
  return Number(x) - Number(y);
};

/**
 * The page of `items` to show: those matching `query` (in `text(item)`), sorted with `compare`
 * (stable; none keeps their order), `pageSize` to a page. `page` is clamped to the pages there are.
 * Returns {rows, all (every match, sorted), total (matches), count (before searching), page, pages, from, to}.
 */
export function listView(items, { query = "", text = (x) => x.name, compare = null, page = 1, pageSize = 10 } = {}) {
  const list = items || [];
  const found = searchWords(query).length ? list.filter((x) => matches(text(x), query)) : [...list];
  if (compare) found.sort(compare); // Array#sort is stable
  const size = Math.max(1, pageSize || found.length || 1);
  const pages = Math.max(1, Math.ceil(found.length / size));
  const p = Math.min(Math.max(1, Math.floor(page) || 1), pages);
  const start = (p - 1) * size;
  const rows = found.slice(start, start + size);
  return { rows, all: found, total: found.length, count: list.length, page: p, pages, from: rows.length ? start + 1 : 0, to: start + rows.length };
}
