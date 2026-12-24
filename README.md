# Expense Calendar

A local, Google Calendar–style monthly expense tracker built with plain HTML, CSS, and JavaScript. No login, no backend, no dependencies — just open `index.html` and start logging.

The entire month fits on one screen: each day cell shows its **net spend** in warm coral and any **money received** in green. Click a day to add, review, or edit entries.

## Features

- **Whole-month view** — all days of the selected month on a single screen, no scrolling, with a matching mini calendar in the sidebar.
- **Fast entry** — type short lines like `20 auto`, `99 received`, or `207.90 mcd 99 back` and hit Enter.
- **One-tap repeats** — frequently used entries appear as quick-add chips.
- **Paid / got-back model** — every spend stores `paid`, `back`, and `amount = paid − back`. Money you got back is shown in green and already deducted from totals.
- **Clear summaries** — net spend, money back, credited income, **Amount left** (received − net spend), previous month's net spend, monthly budget progress, category split, and biggest expense.
- **Light & dark themes** — compact moon/sun toggle in the top bar; your theme choice is remembered.
- **No-spend days** — mark days with zero spending.
- **CSV backup** — deduplicated import and export for moving or backing up your data.
- **Save to file / Open file** — full JSON backup of all entries, budget, no-spend markers, and theme. In Brave/Chrome, saving to a file also auto-saves later changes to that file during the session.
- **Note sync** — sample `november-data.js` / `december-data.js` files show how to seed a month from an Obsidian note; note-owned rows refresh on load while edits made in the app are preserved.

## Quick start

**Download just `index.html` and double-click it.** It is a self-contained single file with all CSS and JavaScript inlined — no other files, server, or installation needed. It starts **completely empty**: no sample or personal data is bundled, so everyone gets their own fresh calendar. Entries are saved only in that browser's `localStorage`. It works offline too (only the optional DM Sans web font needs internet; a system font is used as a fallback).

To share the app, send that one `index.html` file (or the repo link and ask them to download `index.html` from the file view, not just copy the rendered HTML).

Want to preview it with data first? Open `demo.html` — the same app with anonymized November/December 2026 sample entries inlined.

### Working with the source files

The readable source lives in `template.html`, `style.css`, `app.js`, `november-data.js`, and `december-data.js`. After editing any of those, regenerate both `index.html` (blank) and `demo.html` (with sample data):

```bash
node build.js
```

You can also serve the repo locally instead of using the generated file:

```bash
python -m http.server 8000
# then open http://localhost:8000
```

## Fast entry syntax

| What you type | Result |
| --- | --- |
| `20 auto` | ₹20 spend on "auto" |
| `99 received` | ₹99 received (green income) |
| `207.90 mcd 99 back` | Paid ₹207.90, got ₹99 back → ₹108.90 net spend, ₹99 green "back" |
| `2 samosa 18` | ₹18 spend on "samosa" (leading number treated as quantity) |
| `35 milk` | ₹35 spend on "milk" |

Multiple entries can be pasted at once using **Paste a list for this day** in the day panel — one entry per line. Use **Detailed form** for category, place/note, and explicit type selection.

Categories are guessed from the note text (food, milk, transport, shopping, bills, health, entertainment, other) and can be changed in the detailed form. Milk has its own line in the sidebar category split so daily milk spending is easy to spot.

## How totals work

- **Spend total (coral):** sum of `amount = paid − back` for spend entries.
- **Money back (green):** sum of `back`, already subtracted from the spend total.
- **Received (green):** standalone income entries; not subtracted from spending.
- **Amount left:** `received − net spend` for the month. Turns red if you've spent more than you received. Hidden when no money was received that month.
- **Last month · <Month>:** previous month's net spend, shown in the top bar.
- **Budget:** optional monthly limit set via **Set budget** in the sidebar, with a progress bar.

## Your data

All entries, no-spend markers, quick-add chips, budget, and theme preference are saved in your browser's `localStorage` under `expense-calendar.v3`. Nothing is uploaded anywhere. Because v3 uses a fresh storage key, old data from earlier versions (v1/v2) is never loaded — a newly downloaded `index.html` always starts empty even in a browser that has used this app before.

Use **Export CSV** to download a backup (`Date, Kind, Item, Category, Amount, Paid, GotBack, PlaceNote`) and **Import CSV** to restore or merge. Import deduplicates by entry signature while keeping genuine same-day repeats (for example, two identical ₹14.55 train tickets).

### If your browser forgets your data (Brave on local HTML files)

Browsers treat `file://` pages specially, and Brave's privacy features can erase `localStorage` for a local HTML file — even after a refresh. If entries disappear on reload, either:

1. **Keep browser storage enabled for this file:** click the Shields (lion) icon next to the address bar → **Advanced controls** → turn **off** *Forget me when I close this site*. Also check `brave://settings/shields` → turn off *Forget me when I close a site* globally (or add an exception), and under `brave://settings/content/cookies` allow `file:///*` to save site data.
2. **Or use the file-backed option (works regardless of Brave's settings):** click **Save to file** in the sidebar and choose a `.json` file on your computer. In Brave/Chrome, subsequent edits auto-save to that same file. After a refresh or reopening the HTML, click **Open file** and select it to restore everything. If the app detects that local storage is being blocked, it shows a warning so you know to use **Save to file**.

If you'd rather avoid `file://` quirks entirely, serve the folder with `python -m http.server 8000` and open `http://localhost:8000` — localStorage behaves normally there.

### Sample note data

`november-data.js` and `december-data.js` contain **anonymized sample data** pinned to November and December 2026, originally seeded from Obsidian spending notes. They are included so the repository opens with a populated demo calendar.

To use your own note data:

```js
// my-month-data.js
window.DECEMBER_SPENDING_DATA = [
  { day: 5, note: 'milk', amount: 52, category: 'food' },
  { day: 6, note: 'money credited', amount: 500, kind: 'received', category: 'other' },
  { day: 5, note: 'cafe', amount: 108.90, paid: 207.90, back: 99, category: 'food' }
];
```

Include the script before `app.js` in `index.html`. Entries imported from these files are tagged as note-owned (`source: 'note'`) and reconciled on each load, so changing or removing a row in the file updates the calendar without touching entries you added in the app.

For **any other month**, add a script defining `window.EXPENSE_NOTE_DATA` keyed by `YYYY-MM` before `app.js`:

```js
// january-data.js
window.EXPENSE_NOTE_DATA = {
  '2027-01': [
    { day: 2, note: 'milk', amount: 52 },
    { day: 2, note: 'metro ticket', amount: 20 },
    { day: 3, note: 'money credited', amount: 1000, kind: 'received' }
  ]
};
```

Omit `category` and it is guessed from the note text (`milk` → Milk, `metro ticket` → Transport, etc.), so every month gets the same category split and quick-add chips automatically. To start with a completely empty calendar, delete the `<script src="*-data.js">` lines in `index.html` and clear your browser's local storage for this page.

## Project structure

```text
.
├── index.html        # Generated self-contained app, blank (CSS + JS inlined) — share this file
├── demo.html         # Generated self-contained preview with anonymized sample data
├── template.html     # HTML source: layout, day panel, budget modal
├── build.js          # Inlines the sources into index.html and demo.html (node build.js)
├── style.css         # Light/dark themes, calendar grid, responsive styles
├── app.js            # State, fast-entry parser, note sync, CSV, rendering
├── november-data.js  # Sample November 2026 note data
└── december-data.js  # Sample December 2026 note data
```

## Built with

Vanilla HTML5, CSS custom properties, and ES6 JavaScript. No framework, no runtime dependencies. `build.js` uses only Node's built-in `fs` module. The DM Sans font is loaded from Google Fonts with a system-font fallback.
