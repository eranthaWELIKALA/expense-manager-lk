# Monthly Money Plan

A monthly budget planner organised by bank account. Salaries land in banks. Money then leaves each bank directly, as cash, or on a card that is billed the following month. Balances roll forward from month to month.

It has these features:

- **Accounts:** sign up, sign in, password reset, and account settings.
- **Profiles:** one account can hold many profiles. Each profile is a separate money plan (for example a household, a business or a parent's accounts), and you switch between them from the top bar.
- **The month at a glance:** each figure at the top of the Month page shows what has already happened next to what's still to come, each with its own label. **In banks** shows what's there now (only what's ticked off) and what's left at month end. **Money in** shows what's been received and what's still to come. **Spending** shows what's been paid and what's still to pay, with a bar for how far along the month is.
- **Finding things:** long lists are split into tabs: monthly items by kind (bills, budgets, income, moves), the Budgets page (budgets, bills, paid in parts), installments (running, upcoming and paid off), Starting balances (banks, cash, card bills) and History. Each list can be searched (words match the start of a word, so "rent" doesn't find "current"), filtered (by status, type or the account it's paid with), sorted and read a page at a time.
- **Your order, by bank or by holder:** in Setup, **Reorder** puts banks, cash pots and cards in the order you want (salaries and installments too). Drag a row, or move it with its arrows. Accounts are listed in that order everywhere: the Month page, Setup and every list you pick an account from. Each bank, cash pot and card can name its **account holder**. A card or cash pot that names none belongs to the holder of its bank. The Month page can group its accounts by type, by bank (each bank with the cash pots it fills and the cards it pays) or by holder (each person's accounts, bank by bank). Setup can list cards and cash pots the same way.
- **You pick the month:** everything you record (a payment, money moved, income received, a what-if) goes in the month you pick, whatever its date. The forms start on the month you're looking at. So when the salary comes early, what you spend after it can go in next month, and its date stays as the day it happened. A card charge goes on that month's statement. The card's statement date only sets when the statement is made and when the bill is due. Monthly items and installments start in the month you pick, and can have a due day.
- **Pay however you choose:** a monthly expense or budget can have its Pay with set to "Choose when paying". Until it's paid it's in no account. It's listed under Needs a tick, and the month's totals show it as "more to pay from any account". When you tick it off, pick how you paid: the methods you used for it most recently come first, and the last one is already picked. That month's payment then goes into that account. For a budget, each payment goes into its own account, and what's left of the budget still counts as to pay from any account.
- **Starting balances:** at the start of each month, enter what each bank and cash pot really has (More → Starting balances, the Starting balance button on an account, or the reminder on the current month). If interest, bank charges or anything you didn't record changed it, the month starts from what you entered. The difference shows as a "Balance correction" line at the top of the account, and later months carry on from there.
- **Card bills from the statement:** a card's bill comes from what's recorded on the card the month before. When the statement says something different, set the bill to what it says with a note to say why. That could be interest, a fee, what was left unpaid last month, or (in the plan's first month) a statement from before the plan started. Use Set bill on the card, or the card bills section of Starting balances. The bank pays that amount, and the card's balance starts from it.
- **Cash pots:** a cash pot lists every bank you take cash out of (Setup → Cash, pick as many as you like). Cash goes in when you record it with **Move money → Get cash**, which offers the pot's own banks first. There's no planned monthly withdrawal. An older pot that had one keeps it until you edit the pot, which stops it from the month on screen. Earlier months keep theirs, and one you'd already ticked off stays as cash taken out. Removing a withdrawal from a month takes it out of both the bank and the cash pot.
- **Money back and other income:** use **Move money → Money back** to record a refund, an insurance claim or someone paying you back. You link it to the payment it's for. That payment's month then shows what it really cost, and the money lands in the bank, cash pot or card it went back into. A refund onto a card lowers that card's statement. Money that isn't for a payment, such as a gift or a sale, goes under **Money in** and counts as other income.
- **Budgets:** the **Budgets** tab lists every budget in the month (groceries, fuel, electricity), with each payment towards it: its date, amount, the account it came from and the total so far. Each budget also shows how much is left, about how much you can spend per day for the rest of the month, how much each account paid, and how this month compares with the months before. A budget can be paid from several accounts, for example electricity in cash or on a card. You pick them under **Also paid with**, and what's left of the budget stays set aside in its main account. A card payment towards a budget goes on that month's statement, and the Budgets page says which statement that is. Every other monthly item is listed on the **Bills** tab: things paid at once, such as rent or the phone bill. Each shows where it's paid from, when it's due (flagged once it's late) and whether it's paid. You can mark it paid (or unpaid) right there. The page's totals cover the budgets and the bills, so you see the whole month's planned spending, what's spent and what's still to pay. **+ New budget or bill** adds either. Anything paid in more than one go is on the **Paid in parts** tab with its payments. On the Month page, the tag on a budget line (or on a part paid from another account) opens the same list.
- **Sharing:** the owner of a profile invites partners by email as an **editor** or a **viewer**. Invitees accept from a link or from their Invitations page. Owners can change roles, remove people, revoke invitations and see an activity log.

## Quick start

```bash
npm install
npm run dev          # http://localhost:3000
```

If Supabase isn't configured, the app runs in **demo mode**. Accounts and data stay in this browser's `localStorage`, and each browser tab keeps its own session. To try sharing, sign up as one user in one tab and as another user in a second tab.

> Demo mode is **not secure**. Don't enter real financial data.

## Connecting Supabase (production)

1. Create a Supabase project. Choose the region deliberately, because that's where the financial data will be stored.
2. Apply the schema, either with `supabase db push` or by pasting `supabase/migrations/*.sql` into the SQL editor.
3. In **Auth → Providers → Email**, keep **Confirm email** turned on. Invitations are matched to the invitee's *verified* email address. If confirmation is off, anyone could sign up with a partner's email address and accept their invitation.
4. In **Auth → URL configuration**, set the Site URL and add `<your-origin>/sign-in` and `<your-origin>/reset-password` as redirect URLs.
5. Copy `.env.example` to `.env.local` and fill in `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` and `VITE_APP_URL`.

The anon key is designed to be public. Row-Level Security is what protects the data. **Never** ship the `service_role` key to the browser.

## Deploying to GitHub Pages

The workflow in `.github/workflows/deploy-pages.yml` runs lint, tests and the build on every push to `main`, then publishes to Pages.

1. **Settings → Pages → Source:** GitHub Actions.
2. **Settings → Secrets and variables → Actions → Variables:**
   - Add `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`.
   - Set `VITE_APP_URL=https://<user>.github.io/<repo>`.
   - Add `VITE_BASE_PATH=/` only if you use a custom domain.
3. **Supabase → Auth → URL configuration:** set the Site URL to the Pages URL, and add `<pages-url>/sign-in` and `<pages-url>/reset-password` as redirect URLs.

How the Pages limitations are handled:
- **Sub-path:** the site runs under `/<repo>/`. The build `base` and the router `basename` follow `VITE_BASE_PATH`.
- **Deep links:** `404.html` is a copy of `index.html`, so refreshing or opening a deep link works. Those pages are served with HTTP status 404, which is harmless for this app.
- **Security headers:** Pages can't set custom headers, so the CSP is injected as a `<meta>` tag at build time. HTTPS and HSTS come from GitHub on `*.github.io`.

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Start the dev server |
| `npm test` | Run the unit, backend-contract and UI smoke tests (Vitest + jsdom) |
| `npm run test:db` | Apply the migrations to a throwaway Postgres in Docker and run the RLS security checks |
| `npm run lint` | Run ESLint |
| `npm run check` | Run lint, tests and build |

## Architecture

```
src/
  domain/            Pure money logic: months, ledger maths, installments, plan mutations. Unit-tested.
  services/
    backend.js       The backend contract (JSDoc) and adapter selection
    supabase/        Production adapter: Supabase Auth, PostgREST, RPCs, Realtime
    local/           Demo adapter: same rules as the SQL, backed by localStorage
  contexts/          AuthProvider, WorkspaceProvider (account, profiles, invitations),
                     ProfileProvider (load, autosave, conflicts, live updates), ToastProvider
  components/ui/     Reusable primitives: Button, Field, Modal, ConfirmDialog, Panel, Badge,
                     StatCard, AmountInput, Menu, NavTabs, Banner, …
  components/layout/ AppShell, ProfileSwitcher, UserMenu, ErrorBoundary
  features/          auth · plan (Month) · commitments · setup · profiles · invitations · settings
supabase/
  migrations/        Schema, RLS policies, RPCs
  tests/             RLS checks, run by `npm run test:db`
```

**Routes**

- Signed out: `/sign-in`, `/sign-up`, `/forgot-password`, `/reset-password`
- Profiles: `/p/:profileId/{month,commitments,setup}`
- Settings: `/settings/{account,profiles,profiles/:id,invitations}`
- Invitations: `/invite/:id`

### Data model and permissions

| Table | Purpose | Who can read | Who can write |
| --- | --- | --- | --- |
| `accounts` | One row per user | Yourself, plus people you share a profile with | Yourself (name, currency) |
| `profiles` | One money plan (`data` jsonb + `version`) | Members | Owner renames. Data only via `save_profile_data()` (owner or editor) |
| `profile_members` | Who has access, and their role | Members | Owner changes other members. A member can leave |
| `invitations` | Pending access, addressed by email | Owner | Only via the `create_invitation` / `revoke_invitation` / `respond_invitation` RPCs |
| `audit_log` | Append-only trail of access changes | Owner | Only via triggers and RPCs |

- **Concurrency:** saves are optimistic. Each save sends the version it was based on. If a partner saved first, the server rejects the save with `version_conflict`, and the app reloads the partner's version and tells the user. Partner edits also arrive live through Supabase Realtime.
- **Viewed month:** the month you're looking at is kept in the URL (`?m=YYYY-MM`), so partners don't move each other around.

## Security and compliance notes

- Every table has RLS enabled. Column-level grants stop anyone from rewriting `owner_id`, `version` or `data` outside the RPC. The anon role has no access. `npm run test:db` checks all of this.
- Invitations expire after 14 days. They can only be accepted by an account with a matching, confirmed email address. An unknown invitation id and an invitation meant for someone else return the same error, so ids can't be probed.
- Passwords are handled by Supabase Auth. The demo adapter stores them as PBKDF2 hashes, never in plain text.
- Post-login redirects accept only same-origin paths, which prevents open redirects.
- Plan data is financial PII. Keep it out of logs and error reporters (see `ErrorBoundary`).
- Still to do:
  - Send invitation emails from an Edge Function. Today the owner shares the link, and the invitee also sees the invitation in the app.
  - Account deletion and data export for GDPR-style requests. Profile JSON export already exists.
  - A CSP header at the hosting layer.
  - MFA, which Supabase supports.

> Guidance above on data protection (e.g. GDPR, data residency) is technical, not legal advice. Validate it with qualified legal or compliance counsel before handling real customer data.
