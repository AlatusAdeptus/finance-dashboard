# Finance dashboard

A personal budget tracker that runs entirely on your own computer. It shows where your money comes from and where it goes each month, and how your spending compares to the budgets you set. There is no database and no account. Your data lives in plain JSON files.

## Requirements

- Node.js 20 or newer

## Getting started

```
npm install
npm start
```

Then open <http://127.0.0.1:3000>. The app only listens on your own machine. Set `PORT` to use a different port.

## Desktop icon (Windows)

Set it up once:

```
npm run install-shortcut
```

This puts a **Finance dashboard** icon on your Desktop and in the Start menu. Double-click it to open the dashboard in its own window, with no terminal needed.

- If the app isn't running, the icon starts it in the background, which takes a few seconds the first time.
- Closing the window stops the app about 2½ minutes later. If you reopen it before then, it simply carries on.
- If the app can't start, for example because a data file is broken, a message box tells you why. The full log is in `logs/server.log`.
- If your PC sleeps while a window is open, the app may stop. The window then shows a message asking you to close it and double-click the icon again.
- The window is Microsoft Edge in app mode. If Edge isn't installed, your default browser opens instead.
- If you move the project folder, run `npm run install-shortcut` again. To remove the icons, run `npm run remove-shortcut`.

`npm start` still works as before. A server started that way never stops on its own.

## Using it

- **Dashboard:** money in, money out and what's left over for the month, where the money went, budget progress, and your latest transactions. Use the arrows to switch months.
- **Transactions:** add, edit and delete transactions, and search or filter them. When you move a transaction to a different category, the app offers to save a rule, for example "descriptions containing NETFLIX go to Subscriptions". It then shows the other Uncategorized transactions that rule would move, so you can confirm before anything changes.
- **Import:** load a CSV file downloaded from your bank. You match the columns once (one signed amount column, or separate debit and credit columns, plus the date format and decimal comma), and you can save that matching for next time. Transactions that are already saved are skipped, so it's safe to import overlapping date ranges.
- **Budgets:** a monthly limit for each spending category.
- **Categories and Settings:** manage categories, categorization rules, saved import mappings and the currency symbol.

## Your data

Everything is stored in `data/`, in `transactions.json`, `categories.json`, `budgets.json`, `rules.json` and `settings.json`. To back up, copy that folder. Set `DATA_DIR` to keep the data somewhere else.

You can edit the files by hand, even while the app is running, because the app reads them fresh on every request. If an edit leaves a file that isn't valid JSON, the app tells you which file it is and won't write to it until you fix it. It also refuses to start until the file is fixed.

## Development

```
npm test
```

Tests use Node's built-in test runner. The design and plan live in `docs/superpowers/`.
