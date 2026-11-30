# MUNSHI — मुंशी

**India's voice-first digital accountant for small shopkeepers.**  
*Small Business track — Scaler × Wispr Flow: India Runs on Voice.*

> MUNSHI adapts to how India speaks, not the other way round.

A kirana owner taps the mic and says *"Ramesh ne ₹500 ka samaan udhaar liya"*. MUNSHI turns that into a structured ledger entry, shows a confirmation slip (customer, amount, type, date, and how the khata balance will change), and saves it only after the owner confirms. Later they can ask *"Sabse zyada udhaar kis customer ka hai?"* and hear an answer computed directly from their own saved records.

---

## 1. What MUNSHI does

| Area | What works |
|---|---|
| **Voice entry** | Hindi (Devanagari), Hinglish and simple English. Indian number words (*saade chaar hazaar* = 4,500, *dedh sau* = 150, *do hazaar paanch sau* = 2,500). Several entries in one sentence (*"4500 ki sale hui aur 800 ka stock kharida"* produces two slips). |
| **Five transaction types** | Cash sale, credit sale (udhaar), collection (repayment), expense (with category) and stock purchase. Each has its own accounting rule. |
| **Confirm before save** | Every entry appears as a slip first, with *Confirm / Edit / Cancel*. Entries can also be confirmed or cancelled by voice (*"haan, save karo"*, *"rehne do"*). |
| **Asks instead of guessing** | Missing amount, conflicting amounts, two customers with the same name (*"Suresh — doodh wale or Patel?"*), cash-or-udhaar ambiguity, or a new customer name trigger a quick voice/tap follow-up. |
| **Design** | **Kora Studio** direction: warm limestone grounds (`#FAF9F6`), sand metric cards (`#EFECE4`), terracotta voice orb (`#C85A32`), and an unframed hand-drawn Munshi character. |
| **Customer khata** | Balance per customer, full history, *"Udhaar diya"* and *"Payment aaya"* shortcuts, search, and new customer creation. |
| **Questions** | Today's sales, today vs yesterday, one customer's balance, who owes the most, list of debtors, total outstanding, collections, expenses, biggest expense this week, low stock, an item's stock, cash in hand, and the daily summary. |
| **Daily close** | Total, cash and credit sales; collections; cash in; expenses; stock purchases; outstanding credit; a 7-day chart; expense breakdown; top debtors; and low stock. Can be read aloud. |
| **Trust & audit** | Full history of every entry. Reversals and corrections add new audit rows and never delete anything. Idempotent saves ensure a retried confirmation never double-counts. |
| **Basic inventory** | Stock counts (*"Cheeni ke 5 packet bache hain"*), arrivals (*"20 kilo chawal mangwaya"*), and low-stock limits. |
| **Spoken replies** | Sarvam TTS when a key is configured, otherwise the browser's speech synthesis. Can be muted anytime. |
| **Four UI languages** | हिंदी, Hinglish, English and தமிழ் (selectable in onboarding and Settings). |

## 2. Who it is for

Independent kirana, provision, medical and neighbourhood shops in Tier 2/3 cities that keep accounts in khata books, on slips, with calculators or from memory. Many shopkeepers are first-time users of accounting software and are not comfortable with English menus or typing. The interface uses large touch targets (≥48 px), is built mobile-first for bright shop counters, avoids accounting jargon, and formats ₹ with Indian digit grouping.

## Design

**Kora Studio (कोरा स्टूडियो)**: calm daylight craft built with limestone (`#FAF9F6`), sand (`#EFECE4`), indigo (`#273469`), sage (`#356343`), and terracotta (`#B54924`). The brand identity is **Munshi**, a borderless monochrome hand-drawn character (`web/public/munshi.png`) paired with an animated SVG mascot component (`Munshi.jsx`) that reflects six live voice states (`default`, `listening`, `thinking`, `speaking`, `happy`, `concerned`), with all motion disabled under `prefers-reduced-motion`. Installable as a PWA; entries confirmed offline queue on the device and sync on reconnect using the same `request_id`.

## 3. Run locally

Requirements: **Node.js 22.13 or newer** (uses the built-in `node:sqlite`; no native modules to compile).

```bash
npm install
cp .env.example .env     # optional — every key is optional
npm run build            # builds the React app (web/) into dist/
npm start                # http://localhost:3000
npm test                 # builds, then runs 59 tests: ledger rules, Hindi/Hinglish parsing, AI checker, HTTP flow
npm run dev:web          # optional: live-reload frontend on :5173 (proxies /api to :3000)
```

Open on a phone on the same Wi-Fi at `http://<your-computer-ip>:3000`. Browser speech recognition requires HTTPS or `localhost`, so use typed or Demo input on a plain-HTTP LAN address, or serve behind HTTPS.

## 4. Run with Docker Compose

```bash
docker compose up --build
# open http://localhost:3000
```

The app is served on `3000:3000`. Data persists in the `munshi-data` volume across restarts. No API keys are needed to boot. To pass keys, place them in `.env` next to `docker-compose.yml` or export them in the environment.

## 5. Environment variables

| Variable | Required | Purpose |
|---|---|---|
| `SARVAM_API_KEY` | No | Live Indian-language STT (`saaras:v4`) and TTS (`bulbul:v4-flash`). If unset, Settings notes `"SARVAM_API_KEY not set"` and the app uses browser speech. |
| `ANTHROPIC_API_KEY` | No | Claude Haiku as an optional understanding layer, verified by the rules engine. If unset, the deterministic rules engine runs on its own. |
| `MUNSHI_LLM_MODEL` | No | Default `claude-haiku-5-5`. |
| `SARVAM_STT_MODEL`, `SARVAM_TRANSLATE_MODEL`, `SARVAM_TTS_MODEL`, `SARVAM_TTS_SPEAKER`, `SARVAM_TTS_PACE`, `SARVAM_TTS_PITCH` | No | Override Sarvam models and Munshi's voice (default persona `vipul_hi_social`, pace 1.3). |
| `PORT` | No | Default `3000`. |
| `MUNSHI_DB_PATH` | No | Default `./data/munshi.db`. |
| `MUNSHI_SEED_SAMPLE` | No | `true` (default) seeds labelled sample data on first start. |
| `MUNSHI_ALLOW_RESET` | No | `true` (default) enables "Reset demo data" in Settings. Set `false` for production use. |

All keys stay strictly on the server. The browser only calls `/api/*`.

## 6. How demo mode works

- **Demo phrases** (available in Settings and when `MUNSHI_ALLOW_RESET=true` or `?demo=1`): a list of storyboard phrases. Tapping one sends it as **simulated input**, labelled *"Demo — not live speech"*, and saves with `source = demo`.
- **Text box on Home** (*"Likhkar bataiye"*): typed input, labelled *"Typed"* (`source = typed`).
- **Mic** (centre terracotta orb in the bottom navigation bar): real speech input only. The active engine is shown in Settings → *What's live*.
- **Sample data**: 8 sample customers (including two Sureshes to demonstrate ambiguity handling), 10 stock items, and a week of past entries, each carrying a **Sample** badge so it stays clearly separated from real entries.
- Demo and typed entries run through the exact same understanding, confirmation, and ledger pipeline as voice input.

## 7. Live vs simulated

| Capability | Status |
|---|---|
| Speech-to-text | **Live.** Sarvam `saaras:v4` with `SARVAM_API_KEY`, otherwise browser `SpeechRecognition` (Chrome, Edge, Android Chrome). |
| Other Indian languages | **Experimental.** With Sarvam, Tamil, Telugu, Marathi, Bengali and other regional speech is transcribed/translated for parsing. Without keys, Hindi, Hinglish and simple English are understood locally. |
| Intent and entity extraction | **Live.** With `ANTHROPIC_API_KEY`, Claude Haiku reads questions and any entry the rules are unsure about (clear entries like *"Mohan ne 300 wapas diye"* go straight to a slip, saving 2–3 s), using strict tool schemas and read-only ledger tools (`server/brain.js`). A deterministic checker verifies that amounts were heard and customers exist before showing a slip. Without a key, `server/nlu/` handles parsing locally. |
| Ledger, balances, reports | **Live.** SQLite and plain SQL. Nothing is computed by an LLM. |
| Text-to-speech | **Live.** Sarvam `bulbul:v4-flash` streamed as MP3 (playback starts in ~0.3 s) in Munshi's voice (`vipul_hi_social`, paced for a busy counter) with a key, otherwise browser speech synthesis. |
| Demo phrases | **Simulated input**, explicitly labelled wherever used. |

## 8. Accounting rules (in `server/ledger.js`)

- **Cash sale**: sales go up and cash received goes up.
- **Credit sale**: sales go up and the customer's outstanding goes up. **No cash received.**
- **Collection**: the customer's outstanding goes down and cash received goes up. **Not a sale.**
- **Expense**: tracked separately by category, apart from sales.
- **Stock purchase**: tracked on its own line, separate from sales and operating expenses.
- **Reversal**: adds a `reversal` row and stamps the original `reversed_by_id`. Both drop out of totals while preserving full history.
- **Correction**: reverses the original and adds a linked entry with `correction_of_id`.
- **Idempotency**: every save carries a unique client `request_id` enforced in SQLite, so retries return the original row without double-counting.
- **Amounts & Dates**: integer paise and IST business days; future dates and entries over ₹1 crore are rejected.
- **No profit figure**: cost of goods is not recorded, so MUNSHI states *"sales ≠ cash ≠ profit"* instead of inventing margins.

## 9. Project layout

```
server/
  index.js        HTTP server + JSON API (no framework)
  ledger.js       accounting rules, reversals, corrections, reports  <- source of truth
  db.js           SQLite schema + labelled sample data
  nlu/            translit.js (Devanagari->Roman), numbers.js (Indian number words), parse.js (intents/entities)
  understand.js   parse -> optional Claude fallback -> enrich with live balances
  answers.js      question -> answer text (hi / Hinglish / en) from ledger queries
  speech.js       Sarvam STT/TTS (server-side keys)
  brain.js        Claude Haiku with tools + the checker that verifies its proposals
web/              React + Vite PWA (Munshi.jsx, Onboarding.jsx, Screens.jsx, Sheets.jsx,
                  i18n.js, lib.js, public/munshi.png, public/sw.js)
DESIGN.md         design direction (Kora Studio)
test/             node:test suites
```

## 10. Validation plan

Post-prototype pilot goals: 500 active shops in 6 months; 70% of shops using it at least 5 days a week; 80%+ spoken entries confirmed accurately without edits; 30% less time spent on daily closing; and 60% 3-month retention—alongside direct shopkeeper interviews on counter trust, error recovery, and willingness to pay.

---

No secrets, private customer data, or real shop records are in this repository. All sample customer names are fictional.
