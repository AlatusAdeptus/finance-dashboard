# Personal Finance Dashboard v1 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a local-only Node.js budget tracker. It records income and expenses (typed in by hand or imported from bank CSVs), categorizes them with rules, and shows a monthly dashboard with budget progress. All data lives in JSON files.

**Architecture:** An Express 5 server binds to `127.0.0.1`. It serves static plain-HTML/JS pages from `public/` and a JSON API under `/api`. The storage layer reads JSON files fresh on every request and writes them atomically through a single queue. Pure domain modules handle parsing, validation, dedup, rules and the monthly summary, which keeps them easy to unit-test.

**Tech Stack:** Node.js 26 (ESM), Express 5, csv-parse, Chart.js 4 (served from `node_modules`), `node:test` + supertest.

**Spec:** `docs/superpowers/specs/2026-12-01-finance-dashboard-v1-design.md`

## Global Constraints

- Project root: `c:\Projects\finance-dashboard`. All paths below are relative to it.
- `package.json` has `"type": "module"`, `"start": "node server.js"`, `"test": "node --test"`.
- Runtime dependencies are limited to: `express@^5`, `csv-parse@^5`, `chart.js@^4`. The only dev dependency is `supertest`. No database, no bundler, no build step.
- The server listens on `127.0.0.1` only. The port is `process.env.PORT || 3000`. The data dir is `process.env.DATA_DIR || ./data`.
- Nothing loads from a CDN. Chart.js is served from `node_modules/chart.js/dist` at `/vendor/chart.js/`.
- `data/` is git-ignored.
- Money: the JSON stores `amount` as a positive number with at most 2 decimals, and `type` carries the direction. **All arithmetic goes through integer cents** (`toCents`/`fromCents` from Task 2). API responses give money as plain numbers rounded to 2dp.
- Dates are `YYYY-MM-DD` strings and months are `YYYY-MM`.
- IDs come from `crypto.randomUUID()`, except seeded categories, which use fixed slugs (Task 1).
- The built-in category id is `uncategorized`, with `type: "any"`. It can't be deleted and can't have a budget.
- Every request reads from disk; there is no in-memory cache of data. The app never writes a file that currently fails to parse.
- Front end: user-supplied text (descriptions, category names, rule text) is always put into the DOM with `textContent` or `createElement`, never `innerHTML`.

## Review Focus

1. **Real-world CSV quirks:** a UTF-8 BOM, CRLF line endings, quoted fields containing commas, and blank trailing lines should all parse cleanly. Pinned in Task 7 (`readCsv handles BOM, CRLF, quoted commas, blank lines`).
2. **Messy amount cells:** `"£1,234.56"`, `" -45.20 "`, `"(12.00)"` and `"1.234,56"` with decimal comma should parse. A row with both debit and credit empty, or a zero amount, should become an error row instead of crashing the import or being silently dropped. Pinned in Tasks 2 and 7.
3. **Impossible dates:** `31/02/2026` and `2026-13-01` should be rejected, not rolled over into March or the next year. Pinned in Task 2 (`parseDate rejects impossible dates`).
4. **Month boundaries and totals:** a transaction on the last day of the month counts in that month and not the next. Sums like `0.10 + 0.20` must total exactly `0.30`. Pinned in Task 4.
5. **A data file broken by hand while the server runs:** the API should return 500 naming the file, and a following write must leave the broken file byte-for-byte untouched. Pinned in Task 1 and Task 5.

---

### Task 1: Project scaffold and JSON store

**Files:**
- Create: `package.json`, `.gitignore` (contains `node_modules/` and `data/`), `src/store/jsonStore.js`, `src/store/seeds.js`
- Test: `test/store.test.js`

**Interfaces:**
- Produces (`src/store/jsonStore.js`):
  - `class DataFileError extends Error` with a `.file` property (basename, e.g. `"transactions.json"`)
  - `const FILES = { transactions, categories, budgets, rules, settings }` → the `*.json` basenames
  - `async function writeJsonAtomic(filePath: string, data: any, opts?: { retries=5, delayMs=50 }): Promise<void>`: writes `filePath + ".tmp"` (2-space JSON plus a trailing newline), then `fs.rename`s it over the target. On `EPERM`/`EBUSY`/`EACCES` from the rename, it retries up to `retries` times, waiting `delayMs` between tries.
  - `async function ensureDataFiles(dataDir: string): Promise<void>`: creates the dir and any missing file using the seeds. It never touches files that already exist.
  - `function createStore(dataDir: string)` returns:
    - `read(name: keyof FILES): Promise<any>`: reads and parses the file fresh. If parsing fails it throws `DataFileError` with the message `` `${file} is not valid JSON: ${err.message}` ``.
    - `update(names: keyof FILES | Array<keyof FILES>, fn: (data) => newData | Promise<newData>): Promise<newData>`: queued (one global promise chain). It reads all named files fresh, calls `fn`, then writes each result with `writeJsonAtomic`. For one name, `fn` gets and returns the bare value. For an array, it gets and returns an object keyed by name. If any read throws, nothing is written.
    - `checkAll(): Promise<void>`: reads every file and throws the first `DataFileError`.
- Produces (`src/store/seeds.js`): `SEED_CATEGORIES` and `DEFAULTS` (the initial content of each file).

Seed categories (the fixed ids are exact):

```js
[
  { id: 'salary', name: 'Salary', type: 'income' },
  { id: 'other-income', name: 'Other Income', type: 'income' },
  { id: 'rent', name: 'Rent', type: 'expense' },
  { id: 'groceries', name: 'Groceries', type: 'expense' },
  { id: 'transport', name: 'Transport', type: 'expense' },
  { id: 'utilities', name: 'Utilities', type: 'expense' },
  { id: 'eating-out', name: 'Eating Out', type: 'expense' },
  { id: 'subscriptions', name: 'Subscriptions', type: 'expense' },
  { id: 'other', name: 'Other', type: 'expense' },
  { id: 'uncategorized', name: 'Uncategorized', type: 'any' },
]
```

Defaults: `transactions: []`, `budgets: {}`, `rules: []`, `settings: { currencySymbol: '$', importMappings: {} }`.

- [ ] **Step 1: Initialize the repository and package**

Run in `c:\Projects\finance-dashboard`: `git init`, write `package.json` (see Global Constraints), `.gitignore`, then `npm install express@^5 csv-parse@^5 chart.js@^4` and `npm install -D supertest`.
Expected: `node_modules/` exists and `npm test` runs (with 0 tests).

- [ ] **Step 2: Write failing tests in `test/store.test.js`**

Each test uses a fresh `fs.mkdtemp(path.join(os.tmpdir(), 'fin-'))` dir.
- `ensureDataFiles creates all five files with defaults`: after the call, `read('categories')` deep-equals `SEED_CATEGORIES` and `read('settings')` deep-equals `{ currencySymbol: '$', importMappings: {} }`.
- `ensureDataFiles leaves existing files alone`: pre-write `budgets.json` as `{"rent":900}`; after the call, `read('budgets')` deep-equals `{ rent: 900 }`.
- `update writes atomically and leaves no tmp file`: `update('rules', r => [...r, {id:'a'}])`; then `read('rules')` has length 1, and `budgets.json.tmp`/`rules.json.tmp` don't exist.
- `concurrent updates do not lose writes`: `Promise.all` of 20 `update('transactions', t => [...t, {id: i}])` calls gives length 20.
- `read throws DataFileError naming the file`: write `{oops` to `transactions.json`; `read('transactions')` rejects with `DataFileError` whose `.file === 'transactions.json'`.
- `update never writes a broken file` (Review Focus 5): with `{oops` in `transactions.json`, `update('transactions', () => [])` rejects, and the file's bytes still equal `{oops`.
- `multi-file update writes every named file`: `update(['budgets','rules'], d => ({ budgets: {x:1}, rules: [{id:'r'}] }))` persists both.

- [ ] **Step 3: Run the tests to verify they fail**

Run: `npm test`
Expected: FAIL with a module-not-found error for `src/store/jsonStore.js`.

- [ ] **Step 4: Implement `src/store/seeds.js` and `src/store/jsonStore.js` per the Interfaces block**

- [ ] **Step 5: Run the tests to verify they pass**

Run: `npm test`
Expected: all store tests PASS.

- [ ] **Step 6: Commit**

```bash
git add package.json package-lock.json .gitignore src test docs
git commit -m "feat: project scaffold and atomic JSON store"
```

---

### Task 2: Money and date parsing

**Files:**
- Create: `src/domain/money.js`, `src/domain/dates.js`
- Test: `test/money.test.js`, `test/dates.test.js`

**Interfaces:**
- Produces (`money.js`):
  - `toCents(amount: number): number` = `Math.round(amount * 100)`
  - `fromCents(cents: number): number` = `cents / 100`
  - `class AmountParseError extends Error`
  - `parseAmount(raw: string | undefined, { decimalComma = false } = {}): number | null` returns **signed integer cents**, or `null` when the cell is blank or whitespace. It throws `AmountParseError` for anything else unparseable. Rules: trim; strip currency symbols and letters (`/[^\d.,\-()+]/g`); `(x)` or a leading `-` means negative. With `decimalComma`, `.` is the thousands separator and `,` is the decimal; otherwise `,` is the thousands separator and `.` is the decimal. More than 2 decimal places is an error.
- Produces (`dates.js`):
  - `DATE_FORMATS = ['YYYY-MM-DD', 'DD/MM/YYYY', 'MM/DD/YYYY', 'DD.MM.YYYY']`
  - `parseDate(raw: string, format: string): string | null` gives `YYYY-MM-DD`, or `null` if it doesn't match or isn't a real calendar date. Single-digit day and month are accepted; surrounding whitespace is trimmed.
  - `isValidIsoDate(s: string): boolean`, `isValidMonth(s: string): boolean` (`/^\d{4}-(0[1-9]|1[0-2])$/`), `monthOf(isoDate: string): string`

- [ ] **Step 1: Write failing tests**

`money.test.js`:
```js
assert.equal(parseAmount('-45.20'), -4520);
assert.equal(parseAmount(' -45.20 '), -4520);
assert.equal(parseAmount('£1,234.56'), 123456);
assert.equal(parseAmount('(12.00)'), -1200);
assert.equal(parseAmount('1.234,56', { decimalComma: true }), 123456);
assert.equal(parseAmount('-3,5', { decimalComma: true }), -350);
assert.equal(parseAmount('100'), 10000);
assert.equal(parseAmount(''), null);
assert.equal(parseAmount('   '), null);
assert.equal(parseAmount(undefined), null);
assert.throws(() => parseAmount('abc'), AmountParseError);
assert.throws(() => parseAmount('1.234'), AmountParseError); // 3 decimals without decimalComma
assert.equal(toCents(0.1) + toCents(0.2), 30);
```
`dates.test.js`, including a test named `parseDate rejects impossible dates`:
```js
assert.equal(parseDate('2026-12-01', 'YYYY-MM-DD'), '2026-12-01');
assert.equal(parseDate('1/2/2026', 'DD/MM/YYYY'), '2026-02-01');
assert.equal(parseDate('1/2/2026', 'MM/DD/YYYY'), '2026-01-02');
assert.equal(parseDate('31.12.2026', 'DD.MM.YYYY'), '2026-12-31');
assert.equal(parseDate('29/02/2028', 'DD/MM/YYYY'), '2028-02-29');
assert.equal(parseDate('31/02/2026', 'DD/MM/YYYY'), null);
assert.equal(parseDate('2026-13-01', 'YYYY-MM-DD'), null);
assert.equal(parseDate('2026-12-01', 'DD/MM/YYYY'), null);
assert.equal(isValidMonth('2026-12'), true);
assert.equal(isValidMonth('2026-13'), false);
assert.equal(monthOf('2026-11-30'), '2026-11');
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npm test`. Expected: FAIL, modules not found.

- [ ] **Step 3: Implement `money.js` and `dates.js` per the Interfaces block**

Validate calendar dates by building `new Date(Date.UTC(y, m-1, d))` and checking that the y/m/d come back unchanged.

- [ ] **Step 4: Run the tests to verify they pass**

Run: `npm test`. Expected: PASS.

- [ ] **Step 5: Commit**: `git commit -am "feat: amount and date parsing"` (after adding the new files).

---

### Task 3: Validation, rules and duplicate detection

**Files:**
- Create: `src/domain/validate.js`, `src/domain/rules.js`, `src/domain/dedup.js`
- Test: `test/validate.test.js`, `test/rules.test.js`, `test/dedup.test.js`

**Interfaces:**
- Consumes: `toCents`, `fromCents` (Task 2); `isValidIsoDate` (Task 2).
- Produces (`validate.js`):
  - `validateTransaction(input, categories): { ok: true, value: { date, description, amount, type, categoryId } } | { ok: false, error: string }`. The date must be valid ISO. The description is trimmed, non-empty, and at most 200 characters. The amount is a finite number > 0, rounded to 2dp via cents. The type is `income` or `expense`. The `categoryId` must exist. The category type must equal the type, **unless** the category type is `any`.
  - `validateCategoryInput(input, categories, { excludeId } = {}): { ok, value: { name, type } } | { ok: false, error }`. The name is trimmed, non-empty, at most 50 characters, and unique case-insensitively (ignoring `excludeId`). The type is `income` or `expense`.
- Produces (`rules.js`):
  - `normalizeDescription(s: string): string`: trim, lowercase, and collapse runs of whitespace to one space.
  - `matchRule(description: string, rules: Rule[]): string | null`: returns the `categoryId` of the first rule whose normalized `contains` is a substring of the normalized description. Rules with empty `contains` are skipped.
  - `findRuleMatches(rule: Rule, transactions: Tx[], categories: Category[]): Tx[]`: transactions where `categoryId === 'uncategorized'`, the rule matches the description, and the type equals the type of the rule's category. A rule pointing at an expense category only matches expense transactions.
- Produces (`dedup.js`):
  - `importHash({ date, amount, type, description }): string` = sha256 hex of `` `${date}|${toCents(amount)}|${type}|${normalizeDescription(description)}` ``
  - `markDuplicates(rows, existingTransactions): rows`: rows that already have `status: 'error'` pass through. For the others it sets `hash` and `status`. The algorithm is the spec's count-based rule:

```js
// S = count of each hash among existing transactions (using tx.importHash, or importHash(tx) if missing)
// walk rows in file order; seen[h] = (seen[h] ?? 0) + 1
// status = seen[h] <= S[h] ? 'duplicate' : 'new'
```

- [ ] **Step 1: Write failing tests**

- `validate.test.js`: a valid expense passes, and `amount: 10.005` comes back as `10.01` (rounding through cents); `amount: 0` and `-5` fail; description `'   '` fails; an income transaction to `groceries` fails with an error mentioning type; an income **and** an expense transaction to `uncategorized` both pass; an unknown categoryId fails; `'2026-02-30'` fails; a duplicate category name `'groceries'` (case-insensitive) fails; renaming to the same name with `excludeId` passes.
- `rules.test.js`: `matchRule('  TESCO   Stores 123', [{contains:'tesco stores', categoryId:'groceries'}])` returns `'groceries'`; with two matching rules, the first wins; no match gives `null`; `findRuleMatches` returns only uncategorized transactions of the matching type, never ones already in `eating-out`.
- `dedup.test.js`:
  - `same file imported twice adds nothing`: rows A, A against existing [A, A] gives both `duplicate`.
  - `two identical purchases in one file both count`: rows A, A against [] gives both `new`.
  - `overlapping export keeps the extra copy`: rows A, A against [A] gives `duplicate`, `new`.
  - `hash ignores case and spacing in description`: `importHash({... description:'Coffee  Shop'})` equals the hash with `'coffee shop'`.
  - `error rows pass through`: a row `{status:'error'}` is unchanged.

- [ ] **Step 2: Run the tests to verify they fail**: `npm test`. Expected: FAIL, modules not found.
- [ ] **Step 3: Implement the three modules per the Interfaces block** (use `node:crypto` `createHash('sha256')`).
- [ ] **Step 4: Run the tests to verify they pass**: `npm test`. Expected: PASS.
- [ ] **Step 5: Commit**: `git add src/domain test && git commit -m "feat: validation, rules, duplicate detection"`

---

### Task 4: Monthly summary

**Files:**
- Create: `src/domain/summary.js`
- Test: `test/summary.test.js`

**Interfaces:**
- Consumes: `toCents`, `fromCents`, `monthOf` (Task 2).
- Produces: `monthSummary({ transactions, categories, budgets, month }): Summary`, where

```
Summary = {
  month,                       // 'YYYY-MM'
  totalIn, totalOut, net,      // numbers, 2dp, summed in cents; net = totalIn - totalOut
  byCategory: [{ categoryId, name, spent }],          // expenses only, spent > 0, sorted spent desc; includes 'uncategorized'
  budgets:    [{ categoryId, name, limit, spent, over }], // one per budgets entry whose category still exists, sorted by name; over = spent > limit
  uncategorizedCount,          // this month's txs (any type) with categoryId 'uncategorized'
  recent: Tx[]                 // up to 10 of this month's txs, date desc then createdAt desc
}
```

- [ ] **Step 1: Write failing tests**

- `totals are exact in cents` (Review Focus 4): expenses 0.10 and 0.20 plus income 1000 give `totalOut === 0.3`, `totalIn === 1000` and `net === 999.7`.
- `month boundary` (Review Focus 4): a transaction dated `2026-11-30` is counted for `month: '2026-11'` and not for `'2026-12'`; `2026-12-01` is counted only in December.
- `uncategorized expenses appear in byCategory and totals`, and `uncategorizedCount` counts both an uncategorized income and an uncategorized expense (giving 2).
- `budget progress`: budgets `{ groceries: 600, 'eating-out': 200 }` with 420 groceries and 210 eating-out spending give `[{eating-out, limit:200, spent:210, over:true}, {groceries, limit:600, spent:420, over:false}]` (sorted by name: "Eating Out" before "Groceries").
- `recent is capped at 10 and sorted newest first`.

- [ ] **Step 2: Run the tests to verify they fail**: `npm test`. Expected: FAIL.
- [ ] **Step 3: Implement `monthSummary` per the Interfaces block.**
- [ ] **Step 4: Run the tests to verify they pass**: `npm test`. Expected: PASS.
- [ ] **Step 5: Commit**: `git commit -m "feat: monthly summary"` (after `git add`).

---

### Task 5: App shell, transactions and categories API

**Files:**
- Create: `src/app.js`, `src/routes/transactions.js`, `src/routes/categories.js`, `src/httpError.js`, `test/helpers.js`
- Test: `test/api.transactions.test.js`, `test/api.categories.test.js`

**Interfaces:**
- Consumes: `createStore`, `ensureDataFiles`, `DataFileError` (Task 1); `validateTransaction`, `validateCategoryInput` (Task 3); `isValidMonth`, `monthOf` (Task 2).
- Produces:
  - `src/httpError.js`: `httpError(status: number, message: string): Error` (sets `.status`).
  - `src/app.js`: `createApp({ store }): express.Application`. It parses JSON with `express.json({ limit: '10mb' })`, serves `public/` statically, serves `node_modules/chart.js/dist` at `/vendor/chart.js`, and mounts each router at `/api/<name>`. The error handler maps `.status` errors to `{ error }` with that status, and `DataFileError` to 500 `{ error: `${e.message}. Fix the file by hand; the app will not write to it until it parses.` }`. Anything else becomes 500 `{ error: 'Unexpected error' }`, logged to the console.
  - Each router file exports `default (store) => express.Router()`.
  - `test/helpers.js`: `async function makeApp(): Promise<{ app, store, dataDir }>` creates a temp data dir, runs `ensureDataFiles`, and calls `createApp`.
- Transactions API:
  - `GET /api/transactions?month=YYYY-MM[&categoryId=][&q=]` returns `Tx[]` for that month, filtered by category and by a case-insensitive substring match on the description, sorted date desc then createdAt desc. A missing or invalid `month` gives 400.
  - `POST /api/transactions` (body `{date, description, amount, type, categoryId}`) returns 201 with the created Tx (`id`, `source: 'manual'`, `createdAt` ISO). Validation failure gives 400 `{error}`.
  - `PUT /api/transactions/:id` takes the same body. It keeps `id`, `source`, `importHash` and `createdAt`, and returns 200 with the Tx. Unknown id gives 404.
  - `DELETE /api/transactions/:id` returns 204, or 404.
- Categories API:
  - `GET /api/categories` returns `Category[]`.
  - `POST /api/categories {name, type}` returns 201 with the Category.
  - `PUT /api/categories/:id {name}` renames only (the type can't change); returns 200. `uncategorized` gives 400.
  - `DELETE /api/categories/:id`: `uncategorized` gives 400. Otherwise it runs one `store.update(['transactions','budgets','rules','categories'], …)` that moves the category's transactions to `uncategorized`, deletes `budgets[id]`, removes rules with that `categoryId`, and removes the category. It returns 200 `{ movedTransactions: n }`; an unknown id gives 404.

- [ ] **Step 1: Write failing supertest tests**

- Transactions: create, then list for the month shows it; `GET ?month=2026-13` gives 400; `q=tesc` finds "TESCO STORES"; `categoryId` filter works; PUT keeps `createdAt` and `source`; DELETE then GET gives it gone; POST of an income to `groceries` gives 400 with a JSON `error`; PUT/DELETE of an unknown id gives 404.
- `broken data file returns 500 naming it` (Review Focus 5): write `{oops` to `transactions.json`; `GET /api/transactions?month=2026-12` gives 500 with `body.error` containing `transactions.json`; a following `POST /api/transactions` gives 500 and the file still reads `{oops`.
- Categories: create "Pets"; a duplicate "pets" gives 400; rename works; deleting `uncategorized` gives 400. `delete moves transactions and cleans budgets and rules`: seed a groceries tx, `budgets.groceries=600` and a rule pointing at groceries; DELETE groceries gives `{movedTransactions:1}`, the tx is now `uncategorized`, the budget key is gone and the rule is gone.

- [ ] **Step 2: Run the tests to verify they fail**: `npm test`. Expected: FAIL.
- [ ] **Step 3: Implement `httpError.js`, `app.js`, both routers and `test/helpers.js` per the Interfaces block.** Create an empty `public/` dir with a placeholder `index.html` so the static mount resolves.
- [ ] **Step 4: Run the tests to verify they pass**: `npm test`. Expected: PASS.
- [ ] **Step 5: Commit**: `git commit -m "feat: transactions and categories API"`

---

### Task 6: Budgets, rules and settings API

**Files:**
- Create: `src/routes/budgets.js`, `src/routes/rules.js`, `src/routes/settings.js`
- Modify: `src/app.js` (mount the three routers)
- Test: `test/api.budgets.test.js`, `test/api.rules.test.js`, `test/api.settings.test.js`

**Interfaces:**
- Consumes: `findRuleMatches` (Task 3); `toCents`/`fromCents` (Task 2); `httpError` (Task 5).
- Budgets:
  - `GET /api/budgets` returns `{ [categoryId]: limit }`.
  - `PUT /api/budgets/:categoryId {limit: number | null}`: the category must exist and be `type: 'expense'`, otherwise 400 (this covers `uncategorized`). `null` removes the key. Otherwise the limit is a number > 0 rounded to 2dp. Returns 200 with the full budgets object.
- Rules (`Rule = { id, contains, categoryId }`):
  - `GET /api/rules` returns `Rule[]`.
  - `POST /api/rules {contains, categoryId}` (contains trimmed and non-empty; category exists and isn't `uncategorized`) returns 201 `{ rule, matches: Tx[] }`, where `matches = findRuleMatches(rule, transactions, categories)`.
  - `PUT /api/rules/:id {contains, categoryId}` returns 200 with the Rule. `DELETE /api/rules/:id` returns 204. An unknown id gives 404.
  - `GET /api/rules/:id/matches` returns `{ matches: Tx[] }`.
  - `POST /api/rules/:id/apply` recomputes the matches inside `store.update('transactions', …)` and sets their `categoryId` to the rule's category. Returns `{ moved: n }`.
- Settings:
  - `GET /api/settings` returns the settings object.
  - `PUT /api/settings {currencySymbol}` (trimmed, 1–5 characters) returns 200 with the settings. Other keys in the body are ignored.
  - `DELETE /api/settings/mappings/:name` returns 204; an unknown name gives 404.

- [ ] **Step 1: Write failing tests**

- Budgets: set `groceries` to 600 and GET shows it; `limit:null` removes it; `salary` gives 400; `uncategorized` gives 400; `limit:-1` gives 400.
- Rules: `creating a rule previews uncategorized matches`: seed 3 uncategorized expenses "NETFLIX.COM" and 1 "Netflix" already in `eating-out`; POST `{contains:'netflix', categoryId:'subscriptions'}` returns 3 matches, and the transactions are **unchanged**. `apply moves only uncategorized matches`: POST `/apply` gives `{moved:3}`, and the `eating-out` one is untouched. `contains:'  '` gives 400; `categoryId:'uncategorized'` gives 400.
- Settings: PUT `{currencySymbol:'£'}` persists; `''` gives 400; `'TOOLONG'` gives 400; deleting a mapping seeded directly into `settings.json` gives 204, and unknown gives 404.

- [ ] **Step 2: Run the tests to verify they fail**: `npm test`. Expected: FAIL.
- [ ] **Step 3: Implement the three routers and mount them.**
- [ ] **Step 4: Run the tests to verify they pass**: `npm test`. Expected: PASS.
- [ ] **Step 5: Commit**: `git commit -m "feat: budgets, rules, settings API"`

---

### Task 7: CSV import (parsing and API)

**Files:**
- Create: `src/import/csvImport.js`, `src/routes/import.js`
- Modify: `src/app.js` (mount `/api/import`)
- Test: `test/csvImport.test.js`, `test/api.import.test.js`

**Interfaces:**
- Consumes: `parseAmount`, `AmountParseError`, `fromCents` (Task 2); `parseDate`, `DATE_FORMATS` (Task 2); `matchRule` (Task 3); `importHash`, `markDuplicates` (Task 3).
- Mapping shape (also how mappings are saved under `settings.importMappings[name]`):

```
Mapping = {
  hasHeader: boolean,
  dateColumn: number, dateFormat: one of DATE_FORMATS,
  descriptionColumn: number,
  amountMode: 'signed' | 'debitCredit',
  amountColumn?: number, invertSign?: boolean,        // signed
  debitColumn?: number, creditColumn?: number,         // debitCredit
  decimalComma: boolean
}   // column indexes are 0-based
```

- Produces (`csvImport.js`):
  - `readCsv(text: string): string[][]`: `csv-parse/sync` `parse(text, { bom: true, relax_column_count: true, skip_empty_lines: true, trim: true })`.
  - `validateMapping(m, columnCount): { ok: true } | { ok: false, error }`: every column it uses is an integer from 0 to columnCount−1, and `dateFormat` is in `DATE_FORMATS`.
  - `parseRecords(records: string[][], mapping): ParsedRow[]`, skipping the first record if `hasHeader`. `ParsedRow = { line, date, description, amount, type, status?: 'error', error? }`, where `line` is the 1-based record number. Signed mode: negative means expense, positive means income, and `invertSign` flips that. DebitCredit mode: `net = credit − debit` (blank counts as 0); **both blank** gives an error row `"No amount"`. A net of zero gives the error `"Zero amount"`. A bad date gives `"Unrecognized date '<raw>' for format <fmt>"`. An `AmountParseError` gives `"Unrecognized amount '<raw>'"`. An empty description gives `"Missing description"`. `amount` is the positive `fromCents(|net|)`.
- Import API (the browser reads the file and posts its text):
  - `POST /api/import/preview {csvText}` returns `{ rows: string[][] /* first 10 records */, columnCount }` (the max record length). An empty or unparseable CSV gives 400.
  - `POST /api/import/parse {csvText, mapping}` returns `{ rows: Array<ParsedRow & { categoryId, status: 'new'|'duplicate'|'error' }>, counts: { new, duplicate, error } }`. `categoryId` is `matchRule(...) ?? 'uncategorized'`, and duplicate status comes from `markDuplicates`. An invalid mapping gives 400.
  - `POST /api/import/commit {csvText, mapping, saveMappingAs?}`: inside **one** `store.update(['transactions','rules','settings'], …)` it re-parses, re-marks duplicates against the fresh data, appends the `new` rows as Tx (`source: 'import'`, `importHash`, `createdAt`), and saves the mapping if `saveMappingAs` is non-empty. Returns `{ imported, duplicates, errors }`.

- [ ] **Step 1: Write failing tests**

- `csvImport.test.js`:
  - `readCsv handles BOM, CRLF, quoted commas, blank lines` (Review Focus 1): `'\uFEFFDate,Desc,Amount\r\n2026-12-01,"Shop, Inc",-5.00\r\n\r\n'` gives `[['Date','Desc','Amount'],['2026-12-01','Shop, Inc','-5.00']]`.
  - signed mode: `-5.00` gives an expense of 5; `+2000` gives income 2000; with `invertSign`, `5.00` gives an expense.
  - debitCredit mode (Review Focus 2): debit `'12.50'`/credit `''` gives an expense of 12.5; debit `''`/credit `'£1,000.00'` gives income 1000; both blank gives an error row `'No amount'`; `'0.00'`/`''` gives `'Zero amount'`.
  - decimalComma: `'-1.234,56'` gives an expense of 1234.56.
  - a bad date `'31/02/2026'` with `DD/MM/YYYY` gives an error row and the other rows still parse.
  - `hasHeader:false` keeps the first record.
- `api.import.test.js`:
  - preview returns at most 10 rows plus the columnCount.
  - parse applies rules (seed a rule `tesco → groceries`) and defaults to `uncategorized`.
  - `commit then recommit imports nothing new`: the first commit gives `{imported:3, duplicates:0, errors:1}` for a 4-row CSV with one bad row; the same commit again gives `{imported:0, duplicates:3, errors:1}`.
  - `overlapping export keeps the second identical purchase`: commit a CSV with one "COFFEE 3.10" on 2026-12-01, then a CSV with two of them, gives `imported:1`; the transaction count for that description is 2.
  - `saveMappingAs` stores the mapping in `settings.importMappings`.
  - a mapping with an out-of-range column gives 400.

- [ ] **Step 2: Run the tests to verify they fail**: `npm test`. Expected: FAIL.
- [ ] **Step 3: Implement `csvImport.js` and the import router; mount it.**
- [ ] **Step 4: Run the tests to verify they pass**: `npm test`. Expected: PASS.
- [ ] **Step 5: Commit**: `git commit -m "feat: CSV import with column mapping and dedup"`

---

### Task 8: Dashboard API and server entry point

**Files:**
- Create: `src/routes/dashboard.js`, `server.js`
- Modify: `src/app.js` (mount `/api/dashboard`)
- Test: `test/api.dashboard.test.js`

**Interfaces:**
- Consumes: `monthSummary` (Task 4); `createStore`, `ensureDataFiles`, `DataFileError` (Task 1); `createApp` (Task 5).
- `GET /api/dashboard?month=YYYY-MM` returns `{ ...Summary, currencySymbol }`; an invalid month gives 400.
- `server.js`: resolves `dataDir`, calls `await ensureDataFiles(dataDir)`, then `await store.checkAll()`. On a `DataFileError` it prints `Cannot start: ${e.message}` plus `Fix or remove the file in ${dataDir} and try again.` to stderr and runs `process.exit(1)`; it never writes the file. Otherwise it runs `app.listen(port, '127.0.0.1')` and logs `Finance dashboard running at http://127.0.0.1:${port}`.

- [ ] **Step 1: Write failing tests**: the dashboard returns `totalIn`/`totalOut`/`net`/`budgets`/`currencySymbol` for seeded data; `month=bad` gives 400.
- [ ] **Step 2: Run the tests to verify they fail**: `npm test`. Expected: FAIL.
- [ ] **Step 3: Implement the dashboard router and `server.js`.**
- [ ] **Step 4: Run the tests to verify they pass**: `npm test`. Expected: PASS.
- [ ] **Step 5: Manually check the startup guard**

In PowerShell: `$env:DATA_DIR="$env:TEMP\fin-bad"; mkdir $env:DATA_DIR; Set-Content "$env:DATA_DIR\rules.json" "{oops"; npm start`
Expected: it exits with code 1, prints `Cannot start: rules.json is not valid JSON…`, and `rules.json` still contains `{oops`. Then `Remove-Item Env:DATA_DIR`, run `npm start`, and confirm the log line and that `data/` now holds 5 files.

- [ ] **Step 6: Commit**: `git commit -m "feat: dashboard API and server entry"`

---

### Task 9: Front-end shell, Categories, Budgets and Settings pages

**Files:**
- Create: `public/css/styles.css`, `public/js/api.js`, `public/js/format.js`, `public/js/nav.js`, `public/categories.html`, `public/js/categories.js`, `public/budgets.html`, `public/js/budgets.js`, `public/settings.html`, `public/js/settings.js`
- Modify: `c:\Projects\.claude\launch.json` (add a configuration; keep the existing `todo-app` entry)

**Interfaces:**
- Consumes: the API from Tasks 5–6.
- Produces (shared front-end modules, ES modules):
  - `api.js`: `api.get(path)`, `api.post(path, body)`, `api.put(path, body)`, `api.del(path)`. Each resolves to the parsed JSON (or `null` for 204), or throws `Error(body.error || res.statusText)`.
  - `format.js`: `formatMoney(amount: number, symbol: string): string` (2dp with thousands separators, negatives as `-$12.50`), `currentMonth(): 'YYYY-MM'`, `shiftMonth(month, delta): 'YYYY-MM'`, `monthLabel(month): 'December 2026'`, `el(tag, attrs?, ...children)` (a DOM builder that uses `textContent` for strings).
  - `nav.js`: on import, fills `<nav id="nav">` with the links Dashboard (`/`) · Transactions · Import · Budgets · Categories · Settings, and highlights the current page. Also exports `showError(container, message)` and `confirmAction(message): boolean` (wraps `confirm`).
- Every page is a separate HTML file: `<nav id="nav">`, `<main>`, `<link href="/css/styles.css">`, `<script type="module" src="/js/<page>.js">`.
- launch.json entry: `{ "name": "finance-dashboard", "runtimeExecutable": "npm", "runtimeArgs": ["start", "--prefix", "finance-dashboard"], "port": 3000 }`.

Page behavior:
- **Categories:** two lists (Income, Expense), plus Uncategorized shown as built-in with no actions. An add form (name + type), inline rename, and delete. Delete asks for confirmation; if the category has budget or rules, the message says its transactions will move to Uncategorized and its budget and rules will be removed. Afterwards it shows "Moved N transactions to Uncategorized."
- **Budgets:** one row per expense category with a number input for the monthly limit. Save sends `PUT`; clearing the input sends `limit: null`.
- **Settings:** a currency symbol field with save; a saved import mappings list with delete; a rules list with inline edit (contains + category), delete, and "Apply to Uncategorized". The last one calls `GET /matches`, shows the count and the list, and on confirm calls `POST /apply` and shows "Moved N".
- API errors appear inline above the form they belong to.

- [ ] **Step 1: Implement the shared modules, the three pages and the launch.json entry.**
- [ ] **Step 2: Verify in the browser**

Start the preview `finance-dashboard`. For each page, check that:
- the console has no errors
- the nav highlights the current page
- Categories: adding "Pets", renaming it to "Pet care", and deleting it all work
- Budgets: setting Groceries to 600 survives a reload, and clearing it removes it
- Settings: changing the symbol to `£` persists
- typing a name like `<b>x</b>` shows literally, not as bold

- [ ] **Step 3: Commit**: `git commit -m "feat: front-end shell, categories, budgets, settings pages"`

---

### Task 10: Transactions page

**Files:**
- Create: `public/transactions.html`, `public/js/transactions.js`

**Interfaces:**
- Consumes: `api`, `format`, `nav` (Task 9); the transactions, categories, rules and settings APIs.
- URL params: `?month=YYYY-MM&categoryId=…` (the dashboard links here with `categoryId=uncategorized`).

Behavior:
- A month picker (◀ label ▶), a category filter dropdown, and a search box (debounced 250 ms). The table shows Date · Description · Category · Amount (expenses shown negative), with Edit and Delete on each row.
- An add/edit form with date (default today), description, amount, an Income/Expense toggle, and a category dropdown filtered to the selected type plus Uncategorized. Switching the type resets the category if it no longer fits.
- **The rule offer:** after saving an edit that **changed the category** (and the new category isn't Uncategorized), show an inline panel: "Always categorize descriptions containing [ editable text, prefilled with the description ] as <Category>?" with Save rule / No thanks. Save rule sends `POST /api/rules`. If `matches.length > 0`, show "Apply to N other Uncategorized transactions?" with the list; on confirm, `POST /api/rules/:id/apply`, then show "Moved N" and reload the table. If there are no matches, just show "Rule saved."
- Delete asks for confirmation first.

- [ ] **Step 1: Implement the page.**
- [ ] **Step 2: Verify in the browser**

- Add an expense and an income in the current month; both appear and the filters work.
- Add 3 transactions "NETFLIX.COM" as Uncategorized. Edit one to Subscriptions, accept the rule with `netflix`, and confirm the preview says 2. After applying, all 3 are Subscriptions.
- `?categoryId=uncategorized` preselects the filter.
- The console has no errors.

- [ ] **Step 3: Commit**: `git commit -m "feat: transactions page with rule offer and preview"`

---

### Task 11: Import page

**Files:**
- Create: `public/import.html`, `public/js/import.js`, `test/fixtures/signed.csv`, `test/fixtures/debit-credit.csv` (small sample files, also used for manual checks)

**Interfaces:**
- Consumes: `api`, `format`, `nav` (Task 9); the import API (Task 7); `GET /api/settings` for saved mappings.

Behavior, as a 4-step flow on one page:
1. **File:** `<input type="file" accept=".csv">`. Read it with `FileReader.readAsText`, then `POST /preview`.
2. **Map:** a preview table of the first 10 rows. A "Use saved mapping" dropdown (if any exist) fills the form. The fields are:
   - header row checkbox
   - Date column + format select (`DATE_FORMATS`)
   - Description column
   - amount mode radio: *One amount column* (column + "Money out is shown as positive" = invertSign) or *Separate Debit/Credit columns* (two selects)
   - Decimal comma checkbox
   - optional "Save this mapping as…" name

   Column selects are labeled by header text when the header box is checked, otherwise "Column 1…N". Selecting **Review** sends `POST /parse`.
3. **Review:** a table showing every row's status (New / Duplicate, skipped / Error with message), date, description, amount and auto-category, plus counts. Selecting **Import N transactions** sends `POST /commit` (it's disabled when N = 0).
4. **Result:** "Imported N, skipped M duplicates, K errors." with links to the Dashboard and to Uncategorized transactions.

- [ ] **Step 1: Write both fixture CSVs**

- `signed.csv`: header `Date,Description,Amount`, `DD/MM/YYYY`, 5 rows including a quoted description with a comma and one `31/02/2026` row.
- `debit-credit.csv`: header `Date,Details,Debit,Credit`, `YYYY-MM-DD`, 4 rows including one salary credit and one row with both cells blank.

- [ ] **Step 2: Implement the page.**
- [ ] **Step 3: Verify in the browser**

- Importing `signed.csv` with mapping saved as "Test bank" gives Imported 4, 1 error.
- Importing it again with the saved mapping shows 4 Duplicate and gives Imported 0.
- `debit-credit.csv` in Debit/Credit mode gives Imported 3, 1 error, and the salary row shows as income.
- The console has no errors.

- [ ] **Step 4: Commit**: `git commit -m "feat: CSV import page"`

---

### Task 12: Dashboard page

**Files:**
- Create: `public/index.html` (replaces the placeholder), `public/js/dashboard.js`

**Interfaces:**
- Consumes: `GET /api/dashboard` (Task 8); `api`, `format`, `nav` (Task 9); Chart.js from `/vendor/chart.js/`. Load the UMD build that ships in `node_modules/chart.js/dist` (`chart.umd.js` or `chart.umd.min.js`, whichever the installed version has) with a classic `<script>` before the module script.

Behavior (layout from the spec sketch):
- A month header with ◀ ▶ (defaulting to `currentMonth()`) and the month kept in `?month=`.
- Three summary cards: In, Out, Net (Net is colored green when ≥ 0 and red when < 0).
- A spending-by-category doughnut from `byCategory`. When there's no spending, show "No spending this month" instead of an empty chart. Destroy and recreate the chart on month change.
- Budget bars: `spent / limit` with a percentage-width bar, in an over-limit style when `over`. If there are no budgets, show "No budgets set" with a link to Budgets.
- When `uncategorizedCount > 0`: "⚠ N uncategorized transactions →", linking to `/transactions.html?month=…&categoryId=uncategorized`.
- A table of up to 10 recent transactions.
- All money goes through `formatMoney(…, currencySymbol)`.

- [ ] **Step 1: Implement the page.**
- [ ] **Step 2: Verify in the browser**

- With the data from Tasks 10–11, the totals match a hand sum of the month's transactions.
- The chart renders, and a network check shows Chart.js is loaded from `127.0.0.1:3000/vendor/…`, not a CDN.
- An over-budget category is highlighted.
- The uncategorized link lands on the filtered list.
- ◀ to an empty month shows the zero states.
- Take a screenshot as proof.

- [ ] **Step 3: Run the whole test suite**: `npm test`. Expected: all PASS.
- [ ] **Step 4: Write `README.md`** covering: requirements (Node 20+), `npm install`, `npm start`, opening `http://127.0.0.1:3000`, where data lives, backing up by copying `data/`, and that the app refuses to start if a data file is broken.
- [ ] **Step 5: Commit**: `git commit -m "feat: dashboard page and README"`
