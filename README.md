# MUNSHI — मुंशी

**A voice-first digital munim for India's kirana shops.**
Small Business track · Scaler × Wispr Flow: *India Runs on Voice*

A shopkeeper taps the mic and says *"Ramesh ne ₹500 ka samaan udhaar liya"*. Munshi shows a slip (customer, amount, type, and how Ramesh's balance changes), reads it back in Hindi, and saves it only after a "haan". Later they ask *"Sabse zyada udhaar kiska hai?"* and hear the answer, computed from their own ledger.

**Live demo: [munshi-zpab.onrender.com](https://munshi-zpab.onrender.com)** (open it on a phone; tap the mic and speak Hindi or Hinglish)
<sub>Free hosting: the first visit after ~15 min of no traffic takes up to a minute to wake. Data resets on restart; sample shop data is reloaded.</sub>

[![docker compose check](https://github.com/inaveenmeena/munshi/actions/workflows/docker.yml/badge.svg)](https://github.com/inaveenmeena/munshi/actions/workflows/docker.yml)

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
npm install
npm run build        # builds the React app (web/) into dist/
npm start            # http://localhost:3000
npm test             # 61 tests: ledger rules, Hindi/Hinglish parsing, AI checker, HTTP API
npm run dev:web      # optional: live-reload UI on :5173, proxies /api to :3000
```

Browser speech recognition needs HTTPS or `localhost`. On a phone over plain-HTTP Wi-Fi, use typed input or Demo phrases.

---

## What it does

| | |
|---|---|
| **Speak entries** | Hindi, Hinglish and simple English, including Indian number words (*saade chaar hazaar* = 4,500, *dedh sau* = 150) and two entries in one sentence. |
| **Five entry types** | Cash sale, udhaar (credit sale), vasooli (repayment), kharcha (expense, by category), maal kharid (stock purchase). |
| **Confirm before save** | Every entry is a slip with Confirm / Edit / Cancel, by tap or by voice (*"haan, save karo"*, *"rehne do"*). |
| **Asks, never guesses** | Missing amount, two customers with one name (*"Suresh — doodh wale ya Patel?"*), cash-or-udhaar unclear, new customer. |
| **Ask questions** | Today's sales, vs yesterday, a customer's balance, who owes most, debtors list, collections, biggest expense, stock of an item, cash in hand. |
| **Khata & hisaab** | Per-customer balance and history, daily close, 7-day chart, expense breakdown, low stock. |
| **Never loses data** | Mistakes are reversed with a new audit row, never deleted. Retried saves never double-count. Works offline and syncs later. |
| **Four languages** | हिंदी, Hinglish, English, தமிழ். Installable as a PWA. |

---

## How it works

```
mic ──► speech-to-text ──► understand ──► slip on screen ──► "haan" ──► ledger (SQLite)
          Sarvam saaras:v4     rules engine        + Munshi reads it back
          or browser speech    + Claude Haiku      Sarvam bulbul:v4-flash
```

- **Understanding.** Samajh, the rules engine (`server/nlu/`), reads every sentence. If it is certain (amount heard, known customer, nothing ambiguous), the slip appears at once. Questions and unclear entries go to **Claude Haiku** with strict tool schemas and read-only ledger tools. A checker then confirms that every amount was actually heard and every customer exists. If Claude is unavailable, the rules answer alone.
- **Ledger.** All money maths is plain SQL on integer paise. No number on screen comes from an LLM.
- **Voice.** Replies stream from Sarvam as MP3 in Munshi's voice (`vipul_hi_social`, pace 1.3) and start playing in about 0.3–0.6 s. Without a key, the browser's own voice is used.
- **Speed.** A clear entry shows its slip instantly, and Munshi starts speaking in about 0.5 s. Questions take about 3 s.

| Capability | With keys | Without keys |
|---|---|---|
| Speech-to-text | Sarvam `saaras:v4` (Hindi + regional languages) | Browser speech recognition (Chrome, Edge, Android) |
| Understanding | Rules + Claude Haiku | Rules only |
| Spoken replies | Sarvam `bulbul:v4-flash` | Browser speech synthesis |
| Ledger, reports | Always local | Always local |

**Demo input** is always labelled. Phrases tapped from Home or *Settings → Demo* are marked "Demo — not live speech". Typed text is marked "Typed". Both run through the same pipeline as voice. Sample data (8 customers including two Sureshes, 10 stock items, a week of entries) carries a *Sample* badge.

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
| `SARVAM_TTS_PACE` · `SARVAM_TTS_PITCH` | `1.3` · `0` | Voice speed (0.5–2.0) and pitch (−0.5–0.5) |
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
