# MUNSHI — मुंशी

**A voice-first digital munim for India's kirana shops.**
Small Business track · Scaler × Wispr Flow: *India Runs on Voice*

A shopkeeper taps the mic and says *"Ramesh ne ₹500 ka samaan udhaar liya"*. Munshi builds a bill or records a clear entry. For "Ramesh 500" it asks whether Ramesh borrowed or repaid the money. Later they ask *"Sabse zyada udhaar kiska hai?"* and hear the answer, computed from their own ledger.

[Download the PowerPoint](./Munshi.pptx) · [Jump to the Hinglish demo](#hinglish-demo)

Run this branch on localhost for the presentation. Use a fictional shop. The optional hosted version may run a different revision.

---

## Quick start

```bash
docker compose up --build
# open http://localhost:3000
```

No API keys or `.env` needed: the app starts, shows its main screen, and the full ledger works on Samajh, the built-in rules engine. Features that need a key say so in Settings ("key not set"). A GitHub Action runs this exact check on every push.

To use live Sarvam speech and Claude, copy `.env.example` to `.env` and fill in the keys.

### Without Docker

Requires **Node.js 22.13+** (uses the built-in `node:sqlite`).

```bash
npm ci
npm run build        # builds the React app (web/) into dist/
npm start            # http://localhost:3000
npm test             # Tests for ledger rules, Hindi/Hinglish parsing, AI checker, HTTP API
npm run dev:web      # optional: live-reload UI on :5173, proxies /api to :3000
```

Use localhost or HTTPS for microphone access. Browser recognition can require a network connection. If the mic fails, choose **Likhein** or use the text field.

## Hinglish demo

**Hands-free walkthrough** — Open **Settings → Live demo**. Eight labelled sample phrases run automatically through the read-only Samajh preview. Pause, step through or replay. The mic stays off. Sample transactions never affect the balances shown in later steps.

**Interactive rehearsal** — Use the seeded shop. Saving a bill changes that shop. For a fresh rehearsal, start with a new database path such as `MUNSHI_DB_PATH=./data/rehearsal.db npm start`.

| Say | What to look for |
| --- | --- |
| Ramesh ko paanch sau udhaar diya | Review the ₹500 credit bill and choose **Bill likhein**. |
| Ramesh kitna baaki hai? | Open his Khata from the answer. His previous balance counts too. |
| Ramesh ne do sau wapas diye | Check the ₹200 repayment and updated balance. |
| Ramesh paanch sau | Munshi asks which way the money moved. Cancel to leave the ledger unchanged. |
| Do kilo cheeni nabbe rupaye cash | Review two kilos at ₹45 each and save the ₹90 sale. |
| Aaj kitni bikri hui? | Check the payment split and open the entries. Repayments are separate from sales. |
| Bijli ka bill baarah sau | Check the ₹1,200 expense in recent entries. |
| Maggi ke bees packet aaye | Open Maal and check the added quantity. |

For a quick editing walkthrough, open **Settings → Demo bill**. The draft stays unsaved until you confirm it.

**Local verification** — 185 automated checks passed. The eight phrases above were exercised through typed input at 390×844 with fictional data. Real shop noise, provider latency, and voice accuracy still need field testing.

---

## What it does

| | |
|---|---|
| **Speak entries** | Hindi, Hinglish and simple English, including Indian number words (*saade chaar hazaar* = 4,500, *dedh sau* = 150) and two entries in one sentence. |
| **Five entry types** | Cash sale, udhaar (credit sale), vasooli (repayment), kharcha (expense, by category), maal kharid (stock purchase). |
| **Save flow** | Clear standalone entries save immediately with Undo. Open bills wait for review. Risky entries ask for clarification. |
| **Clarifications** | Missing amount, two customers with one name (*"Suresh — doodh wale ya Patel?"*), cash-or-udhaar unclear, new customer. |
| **Ask questions** | Today's sales, vs yesterday, a customer's balance, who owes most, debtors list, collections, biggest expense, stock of an item, cash in hand. |
| **Khata & hisaab** | Per-customer balance and history, daily close, 7-day chart, expense breakdown, low stock. |
| **Recovery** | Reversals preserve history. Request IDs protect retries. If an entry cannot reach the server, it can wait in browser storage. Rejected entries stay on that phone for manual retry. Clearing browser data loses unsynced entries. |
| **Four languages** | हिंदी, Hinglish, English, தமிழ். Installable as a PWA. |

---

## How it works

```
mic ──► speech-to-text ──► understand ──► bill review or risk check ──► ledger (SQLite)
          Sarvam saaras:v4     rules engine        + Munshi reads it back
          or browser speech    + Claude Haiku      Sarvam bulbul:v4-flash
```

- **Understanding.** Samajh, the rules engine (`server/nlu/`), reads every sentence. If it is certain (amount heard, known customer, nothing ambiguous), the slip appears at once. Clear customer balances and sales questions use SQL directly. Other questions and unclear entries can go to **Claude Haiku** with strict tool schemas and read-only ledger tools. A checker then confirms that every amount was actually heard and every customer exists. If Claude is unavailable, the rules answer alone.
- **Demo scope.** Anyone with access to this single-shop server can read and change the same book. Use fictional data only.
- **Ledger.** All money maths is plain SQL on integer paise. No number on screen comes from an LLM.
- **Voice.** Replies stream from Sarvam as MP3 in Munshi's voice (`vipul_hi_social`, pace 1.15). Without a key, the browser's own voice is used.
- **Live bill.** Audio captured during connection setup is buffered. Interim text builds a provisional bill. Shorter fragments cannot remove preview rows. The final interpretation replaces the preview before review.

| Capability | With keys | Without keys |
|---|---|---|
| Speech-to-text | Sarvam `saaras:v4` (Hindi + regional languages) | Browser speech recognition (Chrome, Edge, Android) |
| Understanding | Rules + Claude Haiku | Rules only |
| Spoken replies | Sarvam `bulbul:v4-flash` | Browser speech synthesis |
| Ledger, reports | Always local | Always local |

**Privacy.** A fresh demo book uses synthetic activity. With provider keys, audio may go to Sarvam and relevant text and ledger context may go to Claude. Browser speech services may also process audio remotely. Obtain permission before recording. Only the ledger is local by design.

---

## Accounting rules

Defined in `server/ledger.js`:

- **Cash sale:** sales ↑, cash in ↑.
- **Udhaar (credit sale):** sales ↑, customer balance ↑, **no cash**.
- **Vasooli (repayment):** customer balance ↓, cash in ↑, **not a sale**.
- **Expense / stock purchase:** tracked separately from sales.
- **Reversal / correction:** adds a linked row and keeps the original, so history is never lost.
- **Idempotent:** each save carries a unique `request_id`.
- Amounts are integer paise. Dates are IST business days. Future dates and amounts over ₹1 crore are rejected.
- **No profit figure:** cost of goods isn't recorded, so Munshi says *sales ≠ cash ≠ profit*.

---

## Configuration

Every variable is optional (see `.env.example`). Keys stay on the server; the browser only calls `/api/*`.

| Variable | Default | Purpose |
|---|---|---|
| `SARVAM_API_KEY` | — | Live speech-to-text and Munshi's voice |
| `ANTHROPIC_API_KEY` | — | Claude Haiku for questions and unclear entries |
| `MUNSHI_LLM_MODEL` | `claude-haiku-5-5` | Claude model |
| `SARVAM_STT_MODEL` · `SARVAM_STT_MODE` | `saaras:v4` · `transcribe` | Speech-to-text |
| `SARVAM_TTS_MODEL` · `SARVAM_TTS_SPEAKER` | `bulbul:v4-flash` · `vipul_hi_social` | Munshi's voice |
| `SARVAM_TTS_PACE` · `SARVAM_TTS_PITCH` | `1.15` · `0` | Voice speed (0.5–2.0) and pitch (−0.5–0.5) |
| `PORT` | `3000` | HTTP port |
| `MUNSHI_DB_PATH` | `./data/munshi.db` | SQLite file (Docker keeps it in the `munshi-data` volume) |
| `MUNSHI_SEED_SAMPLE` | `true` | Fill the demo shop (six weeks of entries) the first time the book is created |
| `MUNSHI_ALLOW_RESET` | `true` | "Reset demo data" in Settings. Set `false` on a public link |
| `MUNSHI_RATE_LIMIT_PER_MIN` | `30` | Per-visitor limit on paid routes (Claude, Sarvam) |
| `MUNSHI_DAILY_PAID_CALLS` | `3000` | Whole-server daily cap on paid routes; after it, typing still works |
| `MUNSHI_TRUSTED_PROXIES` | `0` | Reverse proxies in front (Render: `1`), so the per-visitor limit reads the real address from `X-Forwarded-For` |

---

## Project layout

```
server/
  index.js          HTTP server + JSON API (no framework)
  ledger.js         accounting rules, reversals, reports (source of truth)
  db.js             SQLite schema + labelled sample data
  nlu/              Samajh: Devanagari→Roman, Indian number words, intents & entities
  understand.js     rules first, Claude Haiku when needed, live balances
  brain.js          Claude Haiku tools + the checker for its proposals
  answers.js        question → answer (hi / Hinglish / en) from ledger queries
  speech.js         Sarvam speech-to-text and streaming voice
web/                React + Vite PWA (screens, sheets, onboarding, Munshi mascot)
assets/             Munshi source drawing (scripts/make-mascot.py builds icons)
test/               node:test suites
DESIGN.md           design system (Kora Studio)
```

---

No secrets, private customer data or real shop records are in this repository. All sample names are fictional.
