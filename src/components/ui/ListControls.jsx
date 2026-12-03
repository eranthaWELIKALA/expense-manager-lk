import React from "react";
import { Button } from "./Button";
import { EmptyState } from "./Display";
import { cx } from "./cx";

/* Controls for a list on screen: tabs for its groups, a search box, sort and filter pickers, and
   pages. They work with useListView (hooks/useListView.js), whose result is `view` below. */

/**
 * Tabs that split a list into groups. tabs: [{value, label, count?}]; a count shows after the label.
 * The arrow keys, Home and End move between tabs.
 */
export function Tabs({ label, tabs, value, onChange, className }) {
  const keys = (e) => {
    const i = tabs.findIndex((t) => t.value === value);
    const to = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: tabs.length - 1 }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    const at = (to + tabs.length) % tabs.length;
    onChange(tabs[at].value);
    const btn = e.currentTarget.querySelectorAll("[role=tab]")[at];
    if (btn) btn.focus();
  };
  return (
    <div className={cx("mseg ltabs", className)} role="tablist" aria-label={label} onKeyDown={keys}>
      {tabs.map((t) => {
        const on = t.value === value;
        return (
          <button key={t.value} type="button" role="tab" aria-selected={on} tabIndex={on ? 0 : -1}
            className={cx(on && "on")} onClick={() => onChange(t.value)}>
            {t.label}{t.count != null && <span className="ct">{t.count}</span>}
          </button>
        );
      })}
    </div>
  );
}

/** A search box. onChange(text). */
export function SearchBox({ value, onChange, label = "Search", placeholder, className }) {
  return (
    <label className={cx("accs-find lfind", className)}>
      <span className="sr-only">{label}</span>
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" /></svg>
      <input type="search" value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder || label} />
    </label>
  );
}

/** A small labelled picker (sort, filter). options: [{value, label}]. onChange(value). */
export function Picker({ label, value, onChange, options, className }) {
  return (
    <label className={cx("lsel", className)}>
      <span>{label}</span>
      <select value={value} onChange={(e) => onChange(e.target.value)}>
        {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    </label>
  );
}

/**
 * A list's bar: its tabs (`tabs`, left) and tools (right): search and sort from `view` (useListView),
 * then any other pickers as children. `search` is the search box's label; the box shows once the list
 * has more than `minSearch` items (or something's typed).
 */
export function ListBar({ tabs, view, search = "Search", minSearch = 3, children, className }) {
  const searching = view && (view.count > minSearch || view.query);
  const sorting = view && view.sorts && view.sorts.length > 1 && view.count > 1;
  return (
    <div className={cx("tabbar lbar", className)}>
      {tabs}
      <div className="lbar-r">
        {searching && <SearchBox value={view.query} onChange={view.setQuery} label={search} />}
        {children}
        {sorting && <Picker label="Sort" value={view.sort} onChange={view.setSort} options={view.sorts} />}
      </div>
    </div>
  );
}

/** Page numbers to show: the first, the last, and those around `page`, with "…" for the gaps. */
export function pageList(page, pages) {
  const want = new Set([1, pages, page - 1, page, page + 1].filter((p) => p >= 1 && p <= pages));
  const out = [];
  [...want].sort((a, b) => a - b).forEach((p, i, all) => {
    if (i && p - all[i - 1] > 1) out.push(p - all[i - 1] === 2 ? p - 1 : "…");
    out.push(p);
  });
  return out;
}

/** "11–20 of 34" with the pages, when there's more than one. `noun`: what's listed ("bills"). */
export function Pager({ view, noun = "items", label = "Pages" }) {
  if (!view || view.pages <= 1) return null;
  const { page, pages } = view;
  return (
    <nav className="pager" aria-label={label}>
      <span className="pager-n">{view.from}–{view.to} of {view.total} {noun}</span>
      <div className="pager-b">
        <button type="button" disabled={page <= 1} onClick={() => view.setPage(page - 1)} aria-label="Previous page">‹</button>
        {pageList(page, pages).map((p, i) => (p === "…"
          ? <span key={"gap" + i} className="pager-gap" aria-hidden>…</span>
          : <button key={p} type="button" aria-current={p === page ? "page" : undefined} aria-label={`Page ${p}`} onClick={() => view.setPage(p)}>{p}</button>))}
        <button type="button" disabled={page >= pages} onClick={() => view.setPage(page + 1)} aria-label="Next page">›</button>
      </div>
    </nav>
  );
}

/** Shown when a search or filter leaves nothing; `onClear` puts everything back. */
export function NoMatch({ query, onClear, children }) {
  return (
    <EmptyState action={onClear && <Button size="sm" onClick={onClear}>{query ? "Clear search" : "Show everything"}</Button>}>
      {children || (query ? `Nothing matches “${query}”.` : "Nothing here.")}
    </EmptyState>
  );
}
