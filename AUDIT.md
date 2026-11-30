# MUNSHI — Product Design & Functional Audit

Audited 30 Nov 2026 against the running build (mobile viewport 375×812) and the source.
The design pass follows the **unslop** method by Damir Sokolovsky ([@heydamir](https://x.com/heydamir), CC BY 4.0): audit against its list of slop signs, set a direction, then fix in nine passes.

---

## 0. Verdict

| Area | Grade | One line |
|---|---|---|
| Ledger / accounting core | **Good** | Integer paise, immutable rows, reversals, idempotent saves. Numbers come from SQL, never from a model. Keep this. |
| Understanding speech ("intelligence") | **Weak** | There is **no ML in the default path.** Understanding is about 400 lines of regex and keyword rules. It handles the 15 scripted demo lines and breaks on ordinary variations, sometimes **confidently and in the wrong direction**. |
| Voice UX | **Weak** | Voice is the input, but the rest of the loop is visual. Munshi says *"check kar lijiye"* instead of reading the entry back, so you cannot confirm with your eyes on a customer. |
| Visual design | **Light-to-medium slop** | Warm and readable, but too many hues, too many sizes and weights, emoji as icons, shadows on every surface, equal-card grids, and no signature. It could be any fintech template. |

---

## 1. What model / AI is actually used today

| Layer | What runs now | Notes |
|---|---|---|
| Speech-to-text | **Browser Web Speech API**, `lang=hi-IN` (Chrome sends audio to Google's cloud recogniser) | Single utterance, `maxAlternatives = 1`, confidence score ignored. No custom vocabulary, so customer names get mangled. Fails on Firefox and in iOS in-app browsers. |
| | Sarvam `saarika:v2.5` (STT) and `saaras:v2.5` (translate) | **Written but never run.** No `SARVAM_API_KEY` is set and it is untested. |
| Intent and entities | **No model.** `server/nlu/parse.js`: keyword regex, a Devanagari transliterator, an Indian-number parser and Levenshtein name matching | Deterministic and fast, but it only knows the phrasings I wrote it for. |
| LLM | Claude `claude-opus-5-5` through `@anthropic-ai/sdk`, structured JSON output (`server/llm.js`) | **Effectively never runs:** (a) `ANTHROPIC_API_KEY` is not set; (b) even with a key it only fires when the rules return `unknown`, and the rules almost always return *something*, often something wrong. (c) Opus is the slowest and most expensive choice for a 1-second shop interaction. |
| Answering questions | 13 hard-coded intents, each with a template answer | Numbers are correct (from SQL). Any question outside the 13 falls back to the full-day summary. |
| Text-to-speech | Browser `speechSynthesis` `hi-IN` | Voice quality depends on the OS. Sarvam `bulbul:v2` is written but unused. |

**So "it is dumb" is accurate.** It is a rules engine dressed as a conversation.

---

## 2. Functional audit — real failures

I ran 22 natural phrasings a kirana owner would actually say (not my demo lines) through the live parser:

| Shopkeeper says | Means | MUNSHI proposes | Severity |
|---|---|---|---|
| *Imran ka udhaar 250 kam kar do* | Collection, Imran's balance −250 | **Credit sale +250** (opposite direction) | 🔴 Critical |
| *Ramesh ko 500 ka maal de diya, baad mein dega* | Credit sale to Ramesh | **Stock purchase ₹500**, no customer | 🔴 Critical |
| *Mohan ka 300 aa gaya* | Collection from Mohan | **Stock purchase ₹300** | 🔴 Critical |
| *Sunita didi 2 kilo cheeni aur 1 litre tel le gayi, 260 ka, paise kal dengi* | One credit sale, ₹260, Sunita | **Three broken cards**, and "kal dengi" (tomorrow) became *yesterday* | 🔴 |
| *Ramesh ne 500 ka samaan liya, 200 diye baaki udhaar* | Sale 500 = cash 200 + credit 300 | A cash sale of 500 plus a credit of 200 with no customer | 🔴 |
| *aaj galla 6200 ka hua* | Cash sale ₹6,200 | "Type unclear". Bug: the spelling normaliser turns `galla` into `gala`, so the keyword never matches | 🟠 |
| *doodh wale ko 1500 diye* | Supplier payment / expense | "Type unclear" | 🟠 |
| *uske khate mein 100 aur jod do* | +100 credit to the last customer | "Type unclear", pronoun not resolved | 🟠 |
| *Ramesh ne is mahine kitna udhaar liya?* | Credit Ramesh took this month | Ramesh's **current balance** (the period is ignored) | 🟠 |
| *Mohan ne pichhle hafte kitna diya?* | Mohan's repayments last week | Mohan's current balance | 🟠 |
| *Kitne ki sale hui aaj UPI mein?* | UPI sales today | All sales today (the UPI filter is ignored) | 🟡 |

> **Update 30 Nov:** every row above is now fixed in the rules engine and covered by regression tests in `test/nlu.test.js` (41 tests passing). The root causes below still apply to new, unseen phrasings, which is why the Haiku plan in §3 remains the next step.

The confidently wrong rows are the real danger. They show up as clean cards with no warning. The confirmation card is the only safety net, and a busy shopkeeper will tap "Sahi hai" on a clean-looking card.

### Root causes
1. **Rules first, LLM last.** The model is only asked when the rules give up, so it can never catch the rules being wrong.
2. **Keyword-to-intent mapping has no grammar of direction.** `kam kar do`, `aa gaya`, `ko … de diya` all flip meaning, and regex does not capture who gave money to whom.
3. **No confidence signal.** Every proposal looks equally certain, whether it was an exact pattern match or a guess.
4. **Questions are a fixed menu.** There is no way to combine customer × period × payment mode × type.
5. **Thin context.** Only the last customer and the one pending card are remembered. There is no list of recent turns, and the shop's own vocabulary is never used to help speech recognition.
6. **The test set is my own 15 phrases.** 29 green tests prove the demo, not real-world accuracy.

---

## 3. Best-practice architecture (what "smart but trustworthy" looks like)

Keep the principle: **the LLM proposes, the code verifies, the human confirms, the ledger is the only truth.** Change who does the understanding.

```
 mic ─► STT (Sarvam saarika, code-mixed, streaming partials)
          │ transcript + alternates + confidence
          ▼
 LLM extractor (tool use, strict schema)  ◄── context: customer list (id, name, note),
          │  propose_entries[] / ask_ledger / clarify      products, last 6 turns, today's date
          ▼
 Deterministic VERIFIER (today's rules, repurposed)
   • every amount must appear in the transcript (numbers.js) → else blocking "amount?"
   • customer_id must exist; a new name must appear in the transcript
   • direction words (kam, wapas, aa gaya, de diya … ko) cross-checked against type
   • rules result vs LLM result disagree → card flagged "please check type/amount"
          ▼
 Confirmation card + SPOKEN READ-BACK ("Ramesh, paanch sau, udhaar — sahi?")
          ▼
 ledger.js (unchanged)  →  answers via read-only TOOLS, never free text numbers
```

### Concrete recommendations

| # | Change | Why |
|---|---|---|
| A1 | **LLM-first extraction with tool use.** Tools: `propose_entries(entries[])`, `clarify(question, field, options)`, plus read-only query tools (`get_summary(from,to,type?,mode?)`, `get_customer(id, from?, to?)`, `list_debtors()`, `expenses_by_category(from,to)`, `stock(product?)`). Use `strict: true` schemas. | Handles direction, partial payments, multiple items, pronouns and any question shape. Answers are composed only from tool results. |
| A2 | **Model: `claude-haiku-5-5`** for extraction and simple questions (fast and cheap, $0.10/$0.50 per M tokens), low effort. Escalate to `claude-sonnet-5-5` only for multi-step questions. Not Opus. | A shop interaction needs to finish in about 1.5 s. Opus adds latency and cost with no benefit for a constrained schema. |
| A3 | **Prompt-cache the shop context** (customer list, products, the system prompt with vocabulary such as galla, baaki, jama, maal, khata). | Lower latency and cost on every turn. |
| A4 | **Keep the rules as a verifier and offline fallback**, not as the brain. Add the grounding checks above. Any rules-vs-LLM disagreement becomes a visible warning. | Kills "confidently wrong" without losing determinism. |
| A5 | **Confidence-driven UX.** High confidence and no disagreement: one-tap or voice "haan". Low confidence: the card opens with the uncertain field highlighted and the question spoken. | Saves taps when sure, adds friction only when needed. |
| A6 | **STT: Sarvam saarika as primary** (built for Indian code-mixed speech), browser as fallback. Use streaming partials if the provider supports them. Use the STT confidence and alternatives. Fuzzy-correct names against the khata list. | The Web Speech API is weak on Hinglish, names and numbers in noise. Test with real shop audio before claiming accuracy. |
| A7 | **Spoken read-back** of every proposal (type, name, amount, the effect on the balance). | True eyes-free use. This is the main voice-UX gap. |
| A8 | **Conversation memory:** the last 6 turns go to the model. Support *"aur 200 ka bhi"*, *"nahi, Mohan ka"*, *"usko 100 aur"*. | This is how people actually talk at a counter. |
| A9 | **Eval set before tuning:** 150–300 real utterances recorded from 5–10 shops, each labelled with the expected JSON. Measure type accuracy, exact amount, exact customer and above all the **confidently-wrong rate** (target < 1%). Run it in CI. | Without this you cannot tell whether a change helped. |
| A10 | **Item-level capture** (*"2 kilo cheeni 90"*) so stock can go down on sales. | Unlocks real inventory later. P1. |

---

## 4. Product-design audit (unslop method)

### 4.1 Signs found

**Surfaces and color**
- Nine semantic hues in the chrome (`--primary` green, `--gold`, `--udhaar` red, `--collect` blue, `--expense` brown, `--stock` purple, `--warn`, `--danger`, `--ok`) on tiles, type chips, report figures and the mic states. Because everything is coloured, nothing stands out. → One accent; type shown by label plus a small dot; colour only on the figure that matters (udhaar).
- `--shadow` (two layers, up to 14px blur) on 9 surface types: tiles, cards, lists, bubbles, the dock buttons, inputs. → Hairline plus `0 1px 2px rgba(0,0,0,.05)`; a soft shadow only on the sheet.
- Mic changes to four hues (green, red, amber, blue). → Ink when idle, khata red when listening, neutral when processing or speaking.

**Type**
- 21 font sizes (11.5 to 34px, including 12.5, 13.5, 14.5). → 6 steps: 13, 15, 17, 20, 28, 40.
- Weight 800 on 5 figures and 700 on 10 elements; 600 is used 17 times. → 400/500, with 600 only for the key figure.
- 12–13px meta text for 45–65-year-old users. → Minimum 14px; body 17px.

**Icons**
- Emoji in the interface: `🎤 Voice`, `⌨ Typed`, `💵 Cash`, `📒 Udhaar`, `ℹ`, `⚠`, `➤`. → One line set, one size and stroke (22px / 1.75 for this audience).
- Icon sizes 16 / 20 / 22 / 24 / 36. → 22 everywhere, 32 in the mic.

**Spacing**
- Off-grid values: 14px ×33, 10px ×25, 6px ×26, 18px ×14, 22px ×9. → A 4px grid (12/16/20/24).
- Radii: 3, 6, 8, 10, 12, 14, 16, 18, 22, 99, 999 and asymmetric chat bubbles. → Controls 10, cards 16, sheet 20, pills only for chips.

**Copy**
- A greeting card takes the prime spot on every visit. The brief asked for the greeting, so keep it as the *spoken* greeting and the first-run state only. The home title becomes the context: *"Aaj · 30 Nov"*.
- Engineer copy in the dock: *"Live speech · browser engine · hi-IN"*. → Shopkeeper copy: *"Hindi mein boliye"*. Move engine details to Settings.
- The **Demo** button sits in the primary dock of a production UI. → Show it only behind `?demo=1` or the Settings toggle.
- English leaks in Hindi mode: `Sample`, `Demo`, `ID`, `OK`. → Translate them.

**Components / layout**
- The home 2×2 grid of four equal tiles plus a wide one, and the report's 8 equal cards, read as a template. → Home: **one hero figure** ("Galle mein aaj: ₹4,800" cash in hand, which is what a shopkeeper actually checks), then a single compact row of sale / udhaar / vasooli / kharcha. Report: one main figure, a ledger-style list and one chart.
- Quick-access tiles duplicate the tab bar (Khata, Stock, Report are in both). → Remove the tiles; keep "Entry jodein" as a secondary link.
- **The mic only exists on Home.** On the Khata tab you cannot say "Ramesh ne 500 diye". → The mic becomes the centre of the tab bar on every tab.
- Fixed chrome is about 200px of 812 (25%), so new cards appear *below* it and the screen scrolls away from the mic. → A proposal appears as a **bottom sheet anchored above the mic**, where the eyes already are. The home feed becomes "Aaj ki entries" (saved items only), not a growing chat log.
- Chart: two coloured series side by side. → Sales in ink and spend as a muted outline; mono day labels; the accent only on today.

**Motion**
- A pulsing ring while listening is legitimate (it is live). Smooth `scrollIntoView` makes buttons move under the finger (I hit this in testing). → No auto-scroll once the sheet pattern is in place.

**Template check:** swap "Munshi" for any fintech name and the screen still fits. **It fails.**

### 4.2 Direction (proposed — needs your OK before I touch code)

- **Product.** A voice khata that turns what a kirana owner says at the counter into a confirmed ledger entry, and answers from it.
- **Character.** Steady, plain-spoken, ledger-exact.
- **World.** The red-cloth khata bahi: ruled cream pages, a double red margin rule, a carbon-pencil ink figure, the galla (cash drawer). Warm-neutral surfaces from the *warm* ramp (`#f7f4ee` / `#fdfbf7`), ink text `#1f1b16`.
- **Moments.** (1) **The entry slip:** the confirmation sheet drawn as a khata line, with the amount in large ink figures and the balance change written as a ledger line `₹0 → ₹500`. (2) **Galle mein aaj**, the one big number on home.
- **Signature.** The **double red margin rule** (khata red `#9e2b25`) on the left edge of entry slips and ledger rows, and nowhere else. Khata red is also the single accent: primary action fill, udhaar figures, the listening mic.

Type: keep **Mukta** (it has real Devanagari and Latin and suits the character). Weights 400/500/600, sizes 13 / 15 / 17 / 20 / 28 / 40, tabular figures.

---

## 5. Prioritised plan

| Priority | Item | Effort |
|---|---|---|
| **P0** | Fix the critical parser bugs now (direction words `kam kar do`, `aa gaya`, `ko … de diya`; the `galla` normaliser bug; `kal dengi` read as the future) and add these 22 phrases to the tests | 1–2 h |
| **P0** | Spoken read-back of every proposal | 30 min |
| **P0** | Mic on every tab; proposal as a bottom sheet above the mic | 2 h |
| **P1** | LLM-first extraction with Haiku 5.5, tool use, grounding verifier and rules cross-check (A1–A5, A8) | 1 day |
| **P1** | Read-only query tools so any question shape works (A1) | ½ day |
| **P1** | Visual pass per the direction above (nine unslop passes) | ½–1 day |
| **P1** | Eval set from real shop audio plus a "confidently-wrong" metric (A9) | ongoing |
| **P2** | Sarvam streaming STT, name biasing (A6), item-level sales (A10), offline queue | later |

---

*Design method: unslop by Damir Sokolovsky ([@heydamir](https://x.com/heydamir)), CC BY 4.0.*
