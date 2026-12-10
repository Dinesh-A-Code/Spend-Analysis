# Spend Analysis: audit report

Date: 10 Dec 2026. Scope: moving the backend to Vercel, three product improvements, and a UX test pass.

## 1. What was done

### A. Backend moved from Render to Vercel
| Item | Result |
|---|---|
| Express app runs as a Vercel function (`backend/api/index.ts`, `vercel.json`) | Done, `/api/health` healthy, connected to Supabase (existing data intact) |
| Environment variables (`DATABASE_URL`, `JWT_SECRET`, `NODE_ENV`) | Set in Vercel production |
| `DATABASE_URL` uses the transaction pooler (port 6543) | Done (serverless needs it) |
| Express trusts one proxy hop (`trust proxy`) | Done, login rate limit sees the real client |
| App API address now points to Vercel | Done (`frontend/.env`, `.env.example`), verified in the built bundle: 0 references to localhost or Render |
| Render leftovers removed (`render.yaml`, keep-alive workflow, legal copy, comments) | Done |

### B. Product improvements
| # | Improvement | What changed |
|---|---|---|
| 1 | **Real dates instead of a fixed demo date** | The app opens on the user's latest transaction (never in the future), or today when there is none. New endpoint `GET /transactions/anchor`. All four main screens use it. The old fixed date `2026-08-31` is gone from the app. |
| 2 | **Add a transaction by hand** | New `POST /transactions` and an "Add" button on Transactions (also offered from the empty Home screen). Expense or income, amount, who, optional category (auto-picked if empty), date (not in the future), optional note. Stored in a hidden "manual" account that is not counted as a bank. |
| 3 | **Pull to refresh, offline banner, retry messages** | Pull down on any screen to reload. A banner shows when the phone is offline or the server can't be reached, retries quietly every 8 s and says "Back online" when it works. Every main screen shows "Couldn't load your data / Try again" instead of a blank page. |

### C. Smaller fixes
- Analytics donut centre: shows the top category (for example "51% Food"), a grey ring and "No spend" when empty (was "100%" always).
- Amounts with paise now show two decimals (₹85.50, not ₹85.5).
- A transaction with no note no longer shows its name twice.
- Payment source "Unknown/Other" is shown as "Other".
- Add form: the Save button stays visible while the keyboard is open.
- Home says "Latest day's spending" when the opening day is not today.

## 2. Verification

| Check | Result |
|---|---|
| Backend tests | 166 passed, 0 failed (17 new, covering manual entry and the opening date) |
| App tests | 100 passed, 0 failed (3 new, money formatting) |
| Type checks (backend and app) | Clean |
| Deployed backend | `/api/health` 200; `/api/transactions/anchor` answers 401 without login (route exists) |
| On-device (emulator, local test backend) | Home opens on the latest activity; Add flow saves, auto-categorises and jumps to today; ₹85.50 formatting; offline banner and error card appear when the server is stopped; screens recover by themselves when it returns |
| Earlier on real phones (Vivo and Redmi) | Home, Analytics (date picker), Profile (statement import row) loaded real data from Vercel |

## 3. User experience test: 21 scenarios

These were **scripted personas run against a test copy of the backend** (a throwaway database), not 20 real people. They check what the app does for different kinds of users and for careless or hostile input. Result: **21 of 21 passed**.

| # | Persona or scenario | Result |
|---|---|---|
| 1 | Brand-new user with no data | Opens on today, shows ₹0, no crash |
| 2 | Cash-only spender, 5 entries | Total ₹475 correct |
| 3 | Student, small decimal amounts | ₹12.50 kept exactly |
| 4 | Salaried user, income and bills | Income not counted as spending |
| 5 | Imports a statement, then adds by hand | Opens on today; statement summary unaffected |
| 6 | Types a future date | Refused: "The date cannot be in the future." |
| 7 | Zero, negative, text or empty amount | All refused |
| 8 | Absurd amount (₹1 trillion) | Refused |
| 9 | Hindi and emoji merchant name | Stored intact |
| 10 | Script and HTML text in the name and note | Stored as plain text, API healthy (the app shows it escaped) |
| 11 | 500-character name | Cut to 80 characters |
| 12 | Double tap on Save | Server accepts both; the app blocks the second tap with a saving state |
| 13 | SQL-injection text | Harmless, table intact |
| 14 | Not logged in | 401 |
| 15 | Garbage or expired token | 401 |
| 16 | One user looking at another's entries | Isolated, nothing leaks |
| 17 | Connects a bank after manual entries, then tries a second | First works, second refused (409) |
| 18 | Disconnects the bank | Hand-added entries kept |
| 19 | "Delete my financial data" | Manual entries removed too |
| 20 | Leap day, a fake 29 Feb 2025, a very old date | Correct accept / refuse |
| 21 | 20 users signing up and adding at the same time | All succeeded in 2.3 s |

## 4. UX problems found during testing, and fixes
1. The Save button was hidden behind the keyboard in the Add form: **fixed** (sticky button).
2. Amounts such as ₹85.5 looked unfinished: **fixed**.
3. A name repeated twice on a list row, and "Unknown/Other" shown: **fixed**.
4. The offline banner did not appear on the emulator because the webview kept reporting "online": **fixed**, it now also reacts to failed requests.

## 5. Not verified, and open items
- The **sticky Save button** was fixed after the last on-device look at the form. It type-checks and builds, but I did not look at it again with the keyboard open.
- The **pull-down spinner** was triggered on the emulator (the screen reloaded) but the animation itself was not captured in a screenshot.
- The **final APK** (Vercel build) is built but **not yet installed**: the phones' wireless debugging had disconnected. Reconnect and install it, or send the file `frontend/android/app/build/outputs/apk/debug/app-debug.apk`.
- **Statement import** with real bank PDFs and Excel files has still not been tested on a device (only generated files).
- **Secrets:** the database password and JWT secret were pasted into a chat. Rotate both, then update them in Vercel.
- **Render:** the service itself still needs deleting in the Render dashboard.
- **Vercel auto-deploys from GitHub** are not connected; the backend is deployed with the CLI.
- **Database certificate** (`DATABASE_CA_CERT`) is still not set, so the Supabase certificate is not verified.
- **Weeks** are still fixed 7-day blocks, not calendar weeks.
- The opening date is "latest activity": a user who last spent months ago opens on that day, not today (they can swipe forward).
