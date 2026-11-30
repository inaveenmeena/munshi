# MUNSHI — मुंशी

**India's voice-first digital accountant for small shopkeepers.**
*Small Business track — Scaler × Wispr Flow: India Runs on Voice.*

> MUNSHI adapts to how India speaks, not the other way round.

A kirana owner taps the mic and says *"Ramesh ne ₹500 ka samaan udhaar liya"*. MUNSHI turns that into a structured ledger entry, shows a confirmation card (customer, amount, type, date, and how the khata balance will change) and saves it only after the owner confirms. Later they can ask *"Sabse zyada udhaar kis customer ka hai?"* and hear an answer computed from their own records.

---

## 1. What MUNSHI does

| Area | What works |
|---|---|
| **Voice entry** | Hindi (Devanagari), Hinglish and simple English. Indian number words (*saade chaar hazaar* = 4,500, *dedh sau* = 150, *do hazaar paanch sau* = 2,500). Several entries in one sentence (*"4500 ki sale hui aur 800 ka stock kharida"* gives two cards). |
| **Five transaction types** | Cash sale, credit sale (udhaar), collection (repayment), expense (with category) and stock purchase. Each has its own accounting rule. |
| **Confirm before save** | Every entry appears as a card first, with *Confirm / Edit / Cancel*. You can also confirm or cancel by voice (*"haan, save karo"*, *"rehne do"*). |
| **Asks instead of guessing** | Missing amount, two different amounts, two customers with the same name (*"Suresh — doodh wale or Patel?"*), cash-or-udhaar unclear, unknown name (shown as a new khata). You can answer the follow-up by voice (*"doodh wale"*, *"do sau"*). |
| **Design** | Khata-book direction: warm paper neutrals, one khata-red accent, ink figures, and a double red margin rule on every entry slip and ledger row. Entries open as a slip sheet above the mic, which sits in the tab bar on every screen. Design pass follows the unslop method by Damir Sokolovsky ([@heydamir](https://x.com/heydamir)). |
| **Customer khata** | Balance per customer, full history, *"Udhaar diya"* and *"Payment aaya"* shortcuts, search, new customers. |
| **Questions** | Today's sales, today vs yesterday, one customer's balance, who owes the most, list of debtors, total outstanding, collections, expenses, biggest expense this week, low stock, an item's stock, cash in hand, and the daily summary. |
| **Daily close** | Total, cash and credit sales; collections; cash in; expenses; stock purchases; outstanding credit; a 7-day chart; where the money went; top debtors; low stock. Can be read aloud. |
| **Trust & audit** | History of every entry. Reversal and correction add new audit rows and never delete anything. Idempotent saves mean a retried "Confirm" never double-counts. Saving, saved and failed states are shown on each card. |
| **Basic inventory** | Stock counts (*"Cheeni ke 5 packet bache hain"*), arrivals (*"20 kilo chawal mangwaya"*), low-stock limits. |
| **Spoken replies** | Sarvam TTS when a key is set, otherwise the browser's voice. Can be muted. |
| **Three UI languages** | हिंदी, Hinglish and English (button at the top). |

## 2. Who it is for

Independent kirana, provision, medical and neighbourhood shops in Tier 2/3 cities that keep accounts in khata books, on slips, with calculators or from memory. The users are often first-time users of accounting software and may not be comfortable with English menus or typing. The UI uses large touch targets, is built for phones first, avoids jargon and uses ₹ formatting with Indian digit grouping.

## Design

**Warm Indian Minimalism**: warm paper, deep ink, muted leaf green (money in / done), earth (attention). The identity is **Munshi**, an original monochrome, hand-drawn, head-and-collar character (flat-top hair, square spectacles, triangular nose, curled handlebar moustache) built as one SVG React component with six expressions: default, listening, thinking, speaking, happy and concerned. His face follows the voice loop. He blinks and glances now and then, and the motion is off under `prefers-reduced-motion`. See every expression and logo variant at `/?mascot`. Interface in हिंदी, Hinglish, English and தமிழ். Installable PWA; confirmed entries made offline wait on the phone and sync on reconnect (same `request_id`, so nothing saves twice), and they never count in totals until saved.

## 3. Run locally

Requirements: **Node.js 22.13 or newer** (it uses the built-in `node:sqlite`; no native modules to compile).

```bash
npm install
cp .env.example .env     # optional — every key is optional
npm run build            # builds the React app (web/) into dist/
npm start                # http://localhost:3000
npm test                 # builds, then 59 tests: ledger rules, Hindi/Hinglish parsing, AI checker, HTTP flow
npm run dev:web          # optional: live-reload frontend on :5173 (proxies /api to :3000)
```

Open on a phone on the same Wi-Fi at `http://<your-computer-ip>:3000`. Browser speech recognition needs HTTPS or `localhost`, so use typed or Demo input on a plain-HTTP LAN address, or put it behind HTTPS.

## 4. Run with Docker Compose

```bash
docker compose up --build
# open http://localhost:3000
```

The app is served on `3000:3000`. Data lives in the `munshi-data` volume, so it survives restarts. No keys are needed to start. To pass keys, put them in `.env` next to `docker-compose.yml`, or export them before running.

## 5. Environment variables

| Variable | Required | Purpose |
|---|---|---|
| `SARVAM_API_KEY` | No | Live Indian-language STT (`saarika`), translation for non-Hindi languages (`saaras`) and TTS (`bulbul`). If unset, the app shows **"SARVAM_API_KEY not set"** in Settings and uses browser speech. |
| `ANTHROPIC_API_KEY` | No | Claude Haiku as the main understanding layer, checked by the rules. If unset, the app uses rules only and says so in Settings. |
| `MUNSHI_LLM_MODEL` | No | Default `claude-haiku-5-5`. |
| `SARVAM_STT_MODEL`, `SARVAM_TRANSLATE_MODEL`, `SARVAM_TTS_MODEL`, `SARVAM_TTS_SPEAKER` | No | Override the Sarvam model names if they change. |
| `PORT` | No | Default `3000`. |
| `MUNSHI_DB_PATH` | No | Default `./data/munshi.db`. |
| `MUNSHI_SEED_SAMPLE` | No | `true` (default) seeds labelled sample data on first start. |
| `MUNSHI_ALLOW_RESET` | No | `true` (default) enables "Reset demo data" in Settings. Set `false` for real use. |

All keys stay on the server. The browser only calls `/api/*`, so keys never reach the frontend.

## 6. How demo mode works

- **Demo phrases** (link under the text box on Home, and in Settings; shown when `MUNSHI_ALLOW_RESET=true` or with `?demo=1`): a list of storyboard phrases. Tapping one sends it as **simulated input**. The conversation labels it *"Demo phrase — simulated input, not live speech"*, and it is saved with `source = demo`.
- **Text box on Home** (*"Likhkar bataiye"*): typed input, labelled *"Typed"* in the slip (`source = typed`).
- **Mic** (centre of the tab bar, on every tab): real speech only. The engine in use is listed in Settings → *What's live*. If no engine is available, the mic is greyed out and the app says so.
- **Sample data**: 8 customers (including two Sureshes, to show the ambiguity check), 10 stock items and a week of past entries. Every sample row carries a **Sample** badge in Khata, Stock and History, so it is never mixed up with your own entries. *Settings → Erase everything* starts with an empty book.
- Demo and typed entries go through **exactly the same** understanding, confirmation and ledger code as speech.

## 7. Live vs simulated

| Capability | Status |
|---|---|
| Speech-to-text | **Live.** Sarvam `saarika` with `SARVAM_API_KEY`, otherwise the browser's SpeechRecognition (Chrome, Edge, Android Chrome). Not simulated. Neither engine has been tested here with real shop noise or many accents yet. |
| Other Indian languages | **Experimental.** With Sarvam, Tamil, Telugu, Marathi, Bengali and other speech is transcribed, then translated to English for parsing. With `ANTHROPIC_API_KEY`, Claude also reads unusual phrasing. Without either, only Hindi, Hinglish and simple English are understood. |
| Intent and entity extraction | **Live.** With `ANTHROPIC_API_KEY`, Claude Haiku 5.5 reads every sentence using strict tool schemas and read-only ledger tools (`server/brain.js`). A deterministic checker then verifies it: the amount must be heard in the transcript, the customer must exist, and any disagreement with the rules is shown on the slip. Without a key, or if the API fails, the rules engine in `server/nlu/` answers on its own. Slips understood by AI are marked "AI". |
| Ledger, balances, reports | **Live.** SQLite and plain SQL. Nothing is computed by an LLM. |
| Text-to-speech | **Live.** Sarvam `bulbul` with a key, otherwise the browser's voice. |
| Demo phrases | **Simulated input**, labelled everywhere it appears. |

## 8. Accounting rules (in `server/ledger.js`)

- **Cash sale**: sales go up and cash received goes up.
- **Credit sale**: sales go up and the customer's outstanding goes up. **No cash.**
- **Collection**: the customer's outstanding goes down and cash received goes up. **Not a sale.**
- **Expense**: counted separately from sales.
- **Stock purchase**: not a sale and not an operating expense. Shown on its own line.
- **Reversal**: adds a `reversal` row and stamps the original `reversed_by_id`. Both then drop out of every total. Nothing is deleted.
- **Correction**: reverses the original and adds a new entry with `correction_of_id`.
- **Idempotency**: every save carries a client `request_id`, which is `UNIQUE` in the database. A retry returns the first row.
- **Amounts** are integer paise. **Dates** are IST business days. Future dates and entries over ₹1 crore are rejected.
- **No profit figure.** Cost of goods is not recorded, so MUNSHI says *"sales ≠ cash ≠ profit"* instead of inventing a margin.

## 9. Short demo flow (about 3 minutes)

1. **Open the shop.** The home screen greets you and shows today's tiles and the large mic.
2. **Credit sale.** *"Ramesh ne ₹500 ka samaan udhaar liya."* The card shows Ramesh, ₹500, Udhaar, Aaj and *"Baaki ₹0 → ₹500 · cash nahi aaya"*. Tap **Confirm** and the "Credit given" tile moves.
3. **Repayment.** *"Mohan ne ₹300 purana udhaar wapas kar diya."* The card shows *₹1,200 → ₹900 · not a new sale*. Say *"haan save karo"*.
4. **Two at once.** *"Aaj saade chaar hazaar ki sale hui aur ₹800 ka stock kharida."* Two cards appear; use **Save all**. Sales show ₹4,500 and stock ₹800, separately.
5. **Ask.** *"Aaj meri total sale kitni hui?"* and *"Sabse zyada udhaar kis customer ka hai?"* are answered aloud from the ledger.
6. **Trust.** *"Suresh ne udhaar liya"* gets two questions: which Suresh, and how much. Say *"doodh wale"*, then *"do sau"*. Then open **Saari entries** and reverse an entry. The original stays, struck through, with a reversal row under it.
7. **Daily close.** Open **Hisaab**, tap *Hisaab sunao* and read through cash, credit, collections, expenses and outstanding. **Saari entries** (from Hisaab or Home) shows the full audit trail.

## 10. Project layout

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
web/              React + Vite PWA (Munshi.jsx = the mascot as an SVG component, i18n.js = hi/Hinglish/en/ta strings,
                  lib.js = API + offline queue, public/sw.js = service worker)
PRODUCT.md        product record · DESIGN.md: design direction (Warm Indian Minimalism)
test/             node:test suites
```

## 11. Known limitations

- Not field-tested yet with real shopkeepers, shop noise or regional accents. All accuracy numbers below are **targets, not results**.
- The rule-based parser covers common Hindi and Hinglish shop phrasing. Unusual phrasing needs the optional Claude key or a rephrase. Names written in Devanagari are matched through a rough transliteration (*"दीपक"* becomes *Dipak*).
- Browser speech recognition depends on the browser (best in Chrome and Android). Firefox and many iOS in-app browsers have none, so use typed input there or set a Sarvam key.
- Inventory is basic. It shows the counts and arrivals you report. Sales do not reduce stock automatically.
- Single shop and single user, with no login. Data stays on the server where it runs. There is no offline queue: if the server cannot be reached, the card shows **Not saved** with a Retry that reuses the same `request_id`.
- No profit, GST, supplier ledger or payment reminders yet (P2).

## 12. Validation plan (targets, not achieved)

These are pilot goals: 500 active shops in 6 months; 70% of shops using it at least 5 days a week; 80% or more of spoken entries correct after confirmation; 30% less time on daily bookkeeping; 60% still using it after 3 months. We would also interview shopkeepers about trust, what they do when MUNSHI mishears, and whether they would pay after a trial.

---

No secrets, private customer data or real shop records are in this repository. All names in the sample data are fictional.
