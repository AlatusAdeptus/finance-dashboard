# Personal Finance Dashboard — v1 Design

Date: 2026-12-01
Status: Approved 2026-12-01

## Intent

A personal budget tracker for one person, run on their own machine. It shows where money comes from and where it goes each month, and how spending compares to a budget per category. v1 is a minimum viable product. It should run locally with `npm start` and be useful from day one.

## Goals

- Record income and expense transactions, by hand and by importing bank CSV exports.
- Categorize transactions. Repeated imports should get categorized automatically through simple rules.
- Set a monthly spending limit per expense category and see progress against it.
- A dashboard for one selected month: totals in/out, net, spending by category, budget progress, and recent transactions.
- Keep all data in plain JSON files that are easy to read, back up and edit by hand.

## Non-goals (v1)

- Multiple accounts or account balances, net worth
- Bank sync or APIs
- Recurring bills, reminders, savings goals
- Multiple currencies (one currency symbol, set once)
- Users, logins, authentication (single local user)
- Multi-month trend charts or reports
- Mobile app; hosting anywhere other than localhost

## Anti-goals (would make v1 a failure even if it works)

- Losing or corrupting data. A crash during a save must never leave a broken JSON file.
- Importing the same bank rows twice, which inflates the totals.
- A heavy setup: a database, a build step, or many dependencies.
- Data leaving the machine. The server binds to localhost only, and all assets are bundled locally (no CDN).

## Constraints

- Node.js (current LTS), local only.
- No database. Persistence is JSON files under `data/`.
- Single user, single currency.

## Approaches considered

| Approach | Trade-off |
|---|---|
| **A. Express server + plain HTML/JS front end, Chart.js** | Fewest dependencies, no build step, easy to read and change. The hand-written UI gets messier if the app grows a lot. |
| B. Express API + React (Vite) front end | Scales better for a big UI, but adds a build step, many dependencies, and about twice the setup. Too much for an MVP. |
| C. Server-rendered Express + EJS, form posts | Least client-side JS, but the interactive CSV preview and column mapping become clunky. |

**Chosen: A.** The user picked it as the fastest path to a running local MVP with the fewest moving parts.

## Design

### Architecture

- An `Express` server (`server.js`) serves static files from `public/` and a JSON REST API under `/api`.
- It listens on `127.0.0.1:3000` by default, and the port can be overridden with `PORT`.
- The front end is plain HTML, CSS and JavaScript (ES modules, no bundler). Chart.js is vendored into `public/vendor/` or served from `node_modules`, never from a CDN.
- CSV parsing happens on the server with a small, established parser (e.g. `csv-parse`). File upload uses `multer` with in-memory storage, or the browser reads the file and posts its text. *(Builder's call.)*

### Data files (`data/`)

The app creates these on first run if they are missing. `data/` is git-ignored.

- `transactions.json`: an array of
  `{ id, date: "YYYY-MM-DD", description, amount: number (positive), type: "income"|"expense", categoryId, source: "manual"|"import", importHash?, createdAt }`
- `categories.json`: an array of `{ id, name, type: "income"|"expense" }`. Seeded with:
  Income: Salary, Other Income. Expense: Rent, Groceries, Transport, Utilities, Eating Out, Subscriptions, Other. There is also a built-in **Uncategorized** category (`type: "any"`) that cannot be deleted. It accepts both income and expense transactions and is exempt from the type-match rule. It appears in both dropdowns. Its transactions count toward Total In / Total Out according to their own type, and its expenses show as a slice in the spending chart. It can't have a budget. *(My call.)*
- `budgets.json`: `{ [categoryId]: monthlyLimit }`. One standing limit applies to every month (not per month in v1). *(My call, for simplicity.)*
- `rules.json`: an array of `{ id, contains: string, categoryId }`, matched case-insensitively against the description. The first matching rule wins.
- `settings.json`: `{ currencySymbol: "$", importMappings: { [name]: mapping } }`.

Amounts are stored as positive numbers, and `type` carries the direction. Use integer cents internally, or round to 2 decimals on every write, so totals don't drift. *(Builder's call which.)*

**Safe writes:** every write goes to `file.tmp` first and is then renamed over the original, retrying the rename briefly if Windows reports the file busy. Writes go through one in-process queue, so two requests can't interleave.

**No in-memory cache:** every request reads the files fresh from disk, so hand edits made while the server is running take effect immediately and are never overwritten. If a file is broken mid-session (for example a typo during a hand edit), the API returns a clear error naming the file, and the server never writes over that file until it parses again. *(My call: data volumes are small, and this keeps hand-editing safe.)*

Deleting a category also removes its budget and any rules that point to it.

### Features

**1. Transactions**
- A list view filtered by month, with optional category filter and text search.
- Add, edit and delete through one form: date, description, amount, income/expense, and category (the dropdown is filtered by type).
- Editing a transaction's category offers "Always categorize descriptions containing ___ as this?". If the user accepts, a rule is saved, prefilled with the description and editable.
- **Applying a new rule to existing data (user's decision):** after a rule is saved, the app finds existing **Uncategorized** transactions that match it and shows a preview ("Apply to 6 existing transactions?" with the list). If the user confirms, they move to the rule's category. Transactions the user has categorized themselves are never changed. If none match, no preview appears. The same "apply to Uncategorized" action is available for any rule from Settings → Rules.

**2. Categories**
- Add, rename and delete categories.
- Deleting a category that has transactions moves those transactions to Uncategorized, after a confirmation.

**3. Budgets**
- Set or clear a monthly limit for each expense category.

**4. CSV import**
1. Upload a `.csv` file.
2. Preview the first ~10 rows in a table.
3. Map the columns:
   - Date column, plus a date format chosen from a short list: `YYYY-MM-DD`, `DD/MM/YYYY`, `MM/DD/YYYY`, `DD.MM.YYYY`.
   - Description column.
   - The amount mode is either:
     - **Single signed amount column**: negative means expense and positive means income, with an option to invert if the bank uses the opposite convention, or
     - **Separate Debit and Credit columns**: Debit means expense and Credit means income, and empty cells count as 0.
   - A "decimal comma" toggle for amounts like `1.234,56`. Currency symbols and thousands separators are stripped.
   - Whether the file has a header row.
   - Optionally save the mapping under a name (for example "My bank") so it can be reused next time.
4. Review: show the parsed rows with their auto-assigned category from the rules, and mark duplicates and rows that couldn't be parsed. The user confirms the import.
5. Result: "Imported N, skipped M duplicates, K errors."

**Duplicate detection (count-based):** `importHash` is a hash of `date + amount + type + normalized description` (trimmed, lowercased, whitespace collapsed). For each hash, count how many times it appears in the file (F) and among saved transactions (S). Import `max(0, F − S)` copies and skip the rest as duplicates. This way, two identical purchases on the same day both count, re-importing a file adds nothing, and overlapping exports never drop a real transaction. `importHash` stays as it was originally set, even if the user later edits the transaction. *(My call: a plain "skip if seen" rule would silently drop real identical purchases when exports overlap.)*

Rows that match no rule go to **Uncategorized**.

**5. Dashboard** (the landing page)
- A month picker that defaults to the current month, with previous/next arrows.
- Summary cards: Total In, Total Out, Net (In − Out).
- Spending by category: a doughnut or bar chart of expenses for the month.
- Budget progress: a bar per budgeted expense category showing spent / limit, highlighted when it is over the limit.
- A count of Uncategorized transactions this month, linking to the filtered transaction list.
- The 10 most recent transactions for the month.

```
 December 2026   ◀ ▶          In: $3,200   Out: $2,140   Net: $1,060
 ───────────────────────────────────────────────────────────────────
 [ spending-by-category chart ]   Groceries  ███████░░░  420 / 600
                                  Eating Out █████████▓  190 / 200
                                  Rent       ██████████  900 / 900
 ⚠ 7 uncategorized transactions →
 Recent: 30 Nov  TESCO STORES   Groceries   -$42.10   ...
```

**6. Settings**
- Currency symbol.
- Manage saved import mappings (delete them).
- Manage categorization rules (list, edit, delete).

### Navigation

A top nav with Dashboard · Transactions · Import · Budgets · Categories · Settings. Each one is a separate static page or a hash route. *(Builder's call.)*

### Errors and validation

- The server validates every write: valid date, amount > 0, known category, and a type that matches the category's type.
- The API returns `400` with a message, and the UI shows it inline.
- If a data file fails to parse on startup, the server refuses to start and prints which file is bad and where. It does not overwrite that file.

### Testing

- Unit tests (Node's built-in `node:test`) for amount parsing (signed, debit/credit, decimal comma, symbols), date parsing for each format, duplicate hashing, rule matching, and the safe-write helper.
- A few API tests for transaction CRUD and the import flow, run against a temporary data directory.

## Left to the builder

- Exact file and module layout, styling and visual design (it should be clean and readable).
- The upload mechanism (multer vs. sending the text from the browser).
- Cents vs. rounded decimals internally, as long as the totals are exact.
- Separate pages vs. hash routing.
- ID generation (`crypto.randomUUID()` is fine).
