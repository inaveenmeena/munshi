# MUNSHI · मुंशी

**A voice-first digital munim for India's kirana shops.**
Small Business track · Scaler × Wispr Flow: *India Runs on Voice*

**Try it live: [munshi-zpab.onrender.com](https://munshi-zpab.onrender.com)** · runs on Render's free plan, so the first load can take about a minute.

The shopkeeper taps the mic and talks the way they already talk at the counter: *"do kilo cheeni aur teen Maggi … aur ek Parle-G bhi … Ramesh ke khate mein likh do"*. Munshi builds the bill as they speak, puts it on Ramesh's khata, and later answers *"Sabse zyada udhaar kiska hai?"* from the shop's own ledger.

<p align="center">
  <img src="docs/screenshots/voice-live.jpg" width="240" alt="Munshi hearing a sale and building the bill live">
  <img src="docs/screenshots/voice-udhaar.jpg" width="240" alt="The same bill moved to Ramesh Sharma's udhaar by voice">
  <img src="docs/screenshots/home.jpg" width="240" alt="Home: today's sales with the cash, UPI and udhaar split">
</p>

- **Speak, don't type.** Hindi, Hinglish and simple English, with Indian number words (*saade chaar hazaar*, *dedh sau*).
- **Trustworthy by design.** Rules check everything a model proposes. An unclear amount, name or direction gets one short question before anything is saved.
- **Runs with no keys.** The full ledger works offline on Samajh, the built-in rules engine. Sarvam and Claude make it better but are optional.

---

## Contents

[Run it](#run-it-locally) · [Live demo](#live-demo) · [Screens](#screens) · [What it does](#what-it-does) · [How it works](#how-it-works) · [Accounting rules](#accounting-rules) · [Quality](#quality-checks) · [Configuration](#configuration) · [Layout](#project-layout)

---

## Run it locally

```bash
docker compose up --build
# open http://localhost:3000
```

No API keys or `.env` needed. A fresh book opens on a fictional sample shop with six weeks of entries. A GitHub Action checks this no-key start on every push.

**Without Docker** (Node.js 22.13+, uses the built-in `node:sqlite`):

```bash
npm ci
npm run build    # React app → dist/
npm start        # http://localhost:3000
```

For a clean rehearsal shop, point at a new database file: `MUNSHI_DB_PATH=./data/rehearsal.db npm start`.

To use Sarvam speech and Claude, copy `.env.example` to `.env` and add the keys. The mic needs `localhost` or HTTPS. If it is blocked, tap **Likhein** and type.

---

## Live demo

Open **Settings → Live demo** for a two-minute guided tour of the real app on a sample shop. Each caption points at the real screen it explains, and Munshi reads it aloud:

| | Chapter | What you see |
|---|---|---|
| 1 | Bolkar bill | *"do kilo cheeni aur teen Maggi"*, then *"aur ek Parle-G bhi"*, then *"Ramesh ke khate mein likh do"*: the bill builds as it is heard and is saved to Ramesh's udhaar |
| 2 | Khata | Who owes what and for how long, then Ramesh's page, then *"Ramesh ne sau rupaye wapas diye"* |
| 3 | Poochiye | *"Sabse zyada udhaar kiska hai?"* and *"Pichle hafte sabse zyada bikri kis din hui?"* |
| 4 | Maal aur Hisaab | Stock that will run out, and the day hour by hour |

The tour plays by itself. Pause, **Peeche**, **Aage** and close are always on the card; the arrow keys and Esc work too. A tap on the app pauses the tour. Its sentences are scripted (no mic), and everything it saves goes to a private copy of the sample shop in server memory, never to your book. With a Sarvam key, Munshi speaks in Vipul's voice.

**Try it yourself.** Tap the mic (or **Settings → Demo vaakya** to tap sentences instead of speaking). On a fresh sample shop:

| Say | What happens |
| --- | --- |
| Ramesh ko paanch sau udhaar diya | A ₹500 udhaar bill for review. **Bill likhein** saves it. |
| Ramesh kitna baaki hai? | His balance, spoken and shown, with a link to his khata |
| Ramesh ne do sau wapas diye | ₹200 repayment, balance updated |
| Ramesh paanch sau | Munshi asks *"Udhaar diya ya paise wapas aaye?"*. Cancel leaves the ledger unchanged. |
| Suresh ne udhaar liya | Munshi asks *"Kitne rupaye?"*: no amount was said |
| Aaj kitni bikri hui? | Today's total with the cash, UPI and udhaar split |
| Pichle hafte sabse zyada bikri kis din hui? | The best day of the last 7 days and its sales |
| Maggi ke bees packet aaye | Stock goes up by 20 on Maal |

---

## Screens

<table>
  <tr>
    <th>Live bill</th><th>Missed item added</th><th>Moved to udhaar</th>
  </tr>
  <tr>
    <td><img src="docs/screenshots/voice-live.jpg" width="230" alt="Live hearing"></td>
    <td><img src="docs/screenshots/voice-bill.jpg" width="230" alt="Bill with three items"></td>
    <td><img src="docs/screenshots/voice-udhaar.jpg" width="230" alt="Udhaar bill for Ramesh Sharma"></td>
  </tr>
  <tr>
    <td>Words appear as they are heard, and rows fill in before the sentence ends.</td>
    <td>"Aur ek Parle-G bhi" adds a line at its learned price. Every row can be edited with a tap.</td>
    <td>"Ramesh ke khate mein likh do" switches the bill to udhaar for that customer.</td>
  </tr>
  <tr>
    <th>One question, not a guess</th><th>Khata</th><th>Customer page</th>
  </tr>
  <tr>
    <td><img src="docs/screenshots/clarify.jpg" width="230" alt="Munshi asks for the amount"></td>
    <td><img src="docs/screenshots/khata.jpg" width="230" alt="Khata: who owes what, by age"></td>
    <td><img src="docs/screenshots/customer.jpg" width="230" alt="Ramesh Sharma's khata"></td>
  </tr>
  <tr>
    <td>No amount heard, so nothing is saved until the shopkeeper answers.</td>
    <td>Total owed, split by how old the udhaar is, with WhatsApp reminders.</td>
    <td>Balance and every bill and payment, newest first.</td>
  </tr>
  <tr>
    <th>Maal</th><th>What to order</th><th>Send to a supplier</th>
  </tr>
  <tr>
    <td><img src="docs/screenshots/maal.jpg" width="230" alt="Maal: stock that runs out soon"></td>
    <td><img src="docs/screenshots/order.jpg" width="230" alt="Order list from the sales rate"></td>
    <td><img src="docs/screenshots/order-supplier.jpg" width="230" alt="Pick a supplier"></td>
  </tr>
  <tr>
    <td>Days left for each item, worked out from how fast it sells.</td>
    <td>Quantities suggested for a week of sales. Change any of them.</td>
    <td>The list opens in WhatsApp, ready to send.</td>
  </tr>
  <tr>
    <th>Home</th><th>Hisaab</th><th></th>
  </tr>
  <tr>
    <td><img src="docs/screenshots/home.jpg" width="230" alt="Home"></td>
    <td><img src="docs/screenshots/hisaab.jpg" width="230" alt="Hisaab: day, week and month reports"></td>
    <td></td>
  </tr>
  <tr>
    <td>Today against the same day last week, and what is owed and running low.</td>
    <td>Day, week and month, hour by hour, with cash actually in hand.</td>
    <td></td>
  </tr>
</table>

Screenshots are from the fictional sample shop at 390×844.

---

## What it does

| | |
|---|---|
| **Voice bills** | Items, quantities and prices as they are spoken. Add, remove or change a line by voice (*"Maggi chaar kar do"*) or by tap. |
| **Five entry types** | Cash sale, udhaar (credit sale), vasooli (repayment), kharcha (expense, by category), maal kharid (stock purchase). |
| **Save flow** | Clear standalone entries save at once with Undo. Bills wait for **Bill likhein**. Risky entries ask first. |
| **Clarifications** | Missing amount, udhaar or repayment unclear, two customers with one name, a new customer, an unusual amount, a repayment larger than what is owed. |
| **Questions** | Today's sales, compared with last week, a customer's balance, who owes most, collections, biggest expense, stock of an item, cash in hand. |
| **Khata and hisaab** | Customer balances and history, WhatsApp reminders with a UPI link, day close, reports by day, week and month. |
| **Maal and suppliers** | Stock by voice (*"Maggi ke bees packet aaye"*), days-left forecast, order lists to suppliers, supplier dues. |
| **Recovery** | Reversals keep history. Request IDs make retries safe. Offline entries wait on the phone and retry with the same ID. |
| **Languages** | हिंदी, Hinglish, English and தமிழ். Installable as a PWA. |

---

## How it works

```
mic ──► speech-to-text ──► Samajh (rules) ──► safety checks ──► bill review ──► ledger (SQLite)
        Sarvam saaras:v4     + Claude Haiku      amount heard?                    + spoken reply
        or browser speech      (optional)        customer exists?                Sarvam bulbul:v4
```

- **Samajh** (`server/nlu/`) reads every sentence. When it is certain (amount heard, known customer, nothing ambiguous), the bill appears at once.
- **Claude Haiku** (optional) handles unusual phrasing. It uses strict tool schemas and read-only ledger tools. It only proposes, and a checker confirms that every amount was actually heard and every customer exists.
- **No number on screen comes from a model.** All money maths is plain SQL on integer paise.
- **Voice.** By default Sarvam streams speech in codemix mode (English words like *PhonePe* stay in Latin script), with RNNoise on the raw mic and a short grace period after Stop. Shop customer and item names are sent as hints. Without a key, the browser's own recognition and voice are used.

| Capability | With keys | Without keys |
|---|---|---|
| Speech-to-text | Sarvam `saaras:v4` streaming | Browser speech recognition (Chrome, Edge, Android) |
| Understanding | Samajh + Claude Haiku | Samajh only |
| Spoken replies | Sarvam `bulbul:v4-flash` | Browser speech synthesis |
| Ledger and reports | Local SQLite | Local SQLite |

**Privacy.** With provider keys, audio goes to Sarvam and relevant text and ledger context may go to Claude. Browser speech services may also process audio remotely. Munshi keeps no recordings. Ask permission before recording anyone.

---

## Accounting rules

Defined in `server/ledger.js`:

- **Cash sale:** sales ↑, cash in ↑.
- **Udhaar:** sales ↑, customer balance ↑, **no cash**.
- **Vasooli:** customer balance ↓, cash in ↑, **not a sale**. Paying more than is owed needs one confirmation of the advance.
- **Expense and stock purchase:** tracked separately from sales.
- **Reversal and correction:** add a linked row and keep the original. Nothing is ever deleted.
- **Idempotent:** every save carries a `request_id`, so a retry never counts twice.
- Amounts are integer paise. Dates are IST business days. Future dates and amounts over ₹1 crore are rejected.
- **No profit figure:** cost of goods isn't recorded, so Munshi says *sales ≠ cash ≠ profit*.

---

## Quality checks

```bash
npm test               # builds the app, then the full node:test suite
npm run synth:counter  # 62 counter scenarios: correct saves and expected holds, 0 unsafe
npm run synth:fresh    # handwritten Hinglish phrases
npm run synth:stress   # thousands of fillers, stutters, digits-as-words and spelling variants
npm run synth:score    # 2,055 synthetic transcripts: exact reads and silent-wrong saves
```

The test suite covers the ledger, Hindi and Hinglish parsing, the model checker, the HTTP API, offline retries and the live demo's isolation. On the synthetic sets there are no silent wrong saves. When Samajh is unsure, it asks. These are text tests. Real shop noise and accuracy on real phones still need field testing.

**Voice Lab** (`MUNSHI_VOICE_LAB=1`, then open `/voice-lab`) is a read-only page for comparing speech pipelines in a noisy room. It scores what was heard, what Samajh understood, and how fast. It never saves and keeps no audio.

---

## Configuration

Every variable is optional (see `.env.example`). Keys stay on the server. The browser only calls `/api/*`.

| Variable | Default | Purpose |
|---|---|---|
| `SARVAM_API_KEY` | — | Live speech-to-text and Munshi's voice |
| `ANTHROPIC_API_KEY` | — | Claude Haiku for unusual phrasing and questions |
| `MUNSHI_LLM_MODEL` | `claude-haiku-5-5` | Claude model |
| `SARVAM_STT_MODEL` · `SARVAM_STT_MODE` | `saaras:v4` · `transcribe` | Speech-to-text for uploaded audio |
| `SARVAM_TTS_MODEL` · `SARVAM_TTS_SPEAKER` | `bulbul:v4-flash` · `vipul_hi_social` | Munshi's voice |
| `SARVAM_TTS_PACE` · `SARVAM_TTS_PITCH` | `1.15` · `0` | Voice speed (0.5–2.0) and pitch (−0.5–0.5) |
| `PORT` | `3000` | HTTP port |
| `MUNSHI_DB_PATH` | `./data/munshi.db` | SQLite file (Docker keeps it in the `munshi-data` volume) |
| `MUNSHI_SEED_SAMPLE` | `true` | Fill the sample shop the first time a book is created |
| `MUNSHI_ALLOW_RESET` | `true` | Demo data switch in Settings. Set `false` on any shared link |
| `MUNSHI_RATE_LIMIT_PER_MIN` | `30` | Per-visitor limit on paid routes (Claude, Sarvam) |
| `MUNSHI_DAILY_PAID_CALLS` | `3000` | Whole-server daily cap on paid routes. After it, typing still works |
| `MUNSHI_TRUSTED_PROXIES` | `0` | Reverse proxies in front, so the per-visitor limit reads `X-Forwarded-For` |
| `MUNSHI_VOICE_LAB` | — | `1` turns on the `/voice-lab` test page |

---

## Project layout

```
server/
  index.js        HTTP server + JSON API (no framework), live-demo sandbox
  ledger.js       accounting rules, reversals, reports: the source of truth
  nlu/            Samajh: transliteration, Indian number words, items, customers, bills, questions
  understand.js   rules first, Claude when needed, risk checks
  brain.js        Claude tools and the checker for its proposals
  answers.js      question → answer (Hindi / Hinglish / English) from SQL
  speech.js       Sarvam speech-to-text and voice; stream.js for live speech
web/src/
  voice/          microphone, live bill, saves, offline queue
  talk/           voice screens: listening, bill, review, done
  screens/        Home, Khata, Maal, Hisaab, orders, suppliers, settings, live demo
  sheets/         forms and pickers
  voice-lab/      the Voice Lab test page
scripts/synth/    synthetic and stress test sets for Samajh
test/             node:test suites
docs/screenshots/ the images in this README
```

---

No secrets, private customer data or real shop records are in this repository. All names and numbers are fictional.
