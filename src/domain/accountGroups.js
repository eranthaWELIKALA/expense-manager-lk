/* Who holds each account, and accounts in groups for a list: by type, by the bank behind them, or by
   holder. Groups and the accounts in them follow the plan's own order, the one chosen in Setup. */

import { HOLDER_MAX, walletBanks } from "./plan";

/** How a list of accounts can be grouped. "holder" only means something once a holder is named. */
export const ACCOUNT_GROUPINGS = [
  { value: "type", label: "Type" },
  { value: "bank", label: "Bank" },
  { value: "holder", label: "Holder" },
];

const TYPES = [{ kind: "bank", label: "Banks" }, { kind: "cash", label: "Cash" }, { kind: "card", label: "Cards" }];

/** An account's own holder, tidied; "" when it names none. */
export const ownHolder = (o) => (o && typeof o.holder === "string" ? o.holder.trim().slice(0, HOLDER_MAX) : "");

/**
 * The bank behind an account: a bank itself, the bank a card's bill is paid from, the first bank a cash
 * pot's cash is taken out of. "" when there's none (or it's been deleted).
 */
export function bankOf(d, kind, o) {
  if (!o) return "";
  const id = kind === "bank" ? o.id : kind === "card" ? o.bank : walletBanks(d, o)[0];
  return id && (d.banks || []).some((b) => b.id === id) ? id : "";
}

/**
 * Who holds an account: its own holder, or (for a card or cash pot that names none) the holder of the
 * bank behind it. "" when nobody is named.
 */
export function holderOf(d, kind, o) {
  const own = ownHolder(o);
  if (own || kind === "bank") return own;
  const id = bankOf(d, kind, o);
  return id ? ownHolder(d.banks.find((b) => b.id === id)) : "";
}

const sameName = (name) => name.toLocaleLowerCase();

/** Every holder named on a bank, cash pot or card, once each (as first spelled), in the plan's order. */
export function holderNames(d) {
  const seen = new Map();
  for (const o of [...(d.banks || []), ...(d.wallets || []), ...(d.cards || [])]) {
    const h = ownHolder(o);
    if (h && !seen.has(sameName(h))) seen.set(sameName(h), h);
  }
  return [...seen.values()];
}

/**
 * Accounts in groups, for a list. `accounts`: [{kind, o, …}] in the plan's order (banks, then cash pots,
 * then cards); `o` is the bank, cash pot or card. `by`:
 *   "type"   — banks, cash, cards (keys "bank", "cash", "card")
 *   "bank"   — each bank with the cash pots taken out of it and the cards it pays; then any with no bank
 *   "holder" — each holder's accounts, bank by bank as above; then any with no holder. Holders come in
 *              the order their first account does, and names match whatever their case.
 * Returns [{key, label, items, bank?, holder?}], none of them empty. A bank group has `bank` (its id, ""
 * for "No bank"); a holder group has `holder` (the name, "" for "No holder").
 */
export function groupAccounts(d, accounts, by = "type") {
  if (by !== "bank" && by !== "holder") {
    return TYPES.map((t) => ({ key: t.kind, label: t.label, items: accounts.filter((a) => a.kind === t.kind) })).filter((g) => g.items.length);
  }
  const banks = d.banks || [];
  const byBank = [
    ...banks.map((b) => ({ key: "bank:" + b.id, label: b.name, bank: b.id, items: [] })),
    { key: "bank:", label: "No bank", bank: "", items: [] },
  ];
  for (const a of accounts) {
    const id = bankOf(d, a.kind, a.o);
    byBank[id ? banks.findIndex((b) => b.id === id) : banks.length].items.push(a);
  }
  if (by === "bank") return byBank.filter((g) => g.items.length);
  const spelled = new Map(holderNames(d).map((h) => [sameName(h), h]));
  const groups = new Map();
  const none = { key: "holder:", label: "No holder", holder: "", items: [] };
  for (const a of byBank.flatMap((g) => g.items)) {
    const h = holderOf(d, a.kind, a.o);
    if (!h) { none.items.push(a); continue; }
    const key = "holder:" + sameName(h);
    const name = spelled.get(sameName(h)) || h;
    if (!groups.has(key)) groups.set(key, { key, label: name, holder: name, items: [] });
    groups.get(key).items.push(a);
  }
  return [...groups.values(), none].filter((g) => g.items.length);
}

/** The groupings that mean something for this plan: by holder only once someone's named. */
export const groupingsFor = (d) => ACCOUNT_GROUPINGS.filter((g) => g.value !== "holder" || holderNames(d).length > 0);
