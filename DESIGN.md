# Design

Direction chosen by the user (30 Nov 2026) from four mocked options: **A · कच्चा बिल — the carbon bill book.** Every shop in India keeps a numbered bill book with a carbon copy underneath; Munshi is that book, written for you.

Mode: Operate. The world lends type, palette, density and one signature move; navigation and controls stay standard.

**Signature move:** the day is a bill pad. Today's totals are bill lines with a fixed amount column, written in carbon-blue handwriting, with the pink carbon copy offset beneath and a black total bar for बाकी उधार. Every proposed entry is a numbered पर्ची (slip) that the shopkeeper confirms; a saved slip gets a दर्ज rubber stamp.

## Type (research: UI/UX Pro Max typography DB, Indian Type Foundry families)

| Role | Family | Use |
|---|---|---|
| Interface | Mukta 400/500/600/700/800 | All labels, body, buttons (Devanagari + Latin) |
| Handwriting | Kalam 400/700 | Amounts ≥ 20px, Munshi's speech, names on slips |
| Printed numbering | IBM Plex Mono 500/600 | Bill numbers, date codes only (Latin) |
| Tamil | Noto Sans Tamil | Fallback for தமிழ் |

Scale (px): 13 · 15 · 17 · 20 · 24 · 32 · 44. Body 17/1.5. Amount column fixed width; amounts right-aligned.

## Space and structure

4 px base. Steps 4 · 8 · 12 · 16 · 24 · 32 · 48. Page gutter 16. Bill pad inner padding 16, line height 52 (touch-safe rows). Touch targets ≥ 48, primary 56. Gaps between targets ≥ 8. Radius 2–4 (paper is square). Rules: frame 1.5 px ink; bill lines 1 px ink 14%; tear line 1.5 px dashed.

## Colour

| Token | Hex | Role |
|---|---|---|
| paper | #F4F0E6 | ground |
| sheet | #FFFDF8 | bill paper |
| ink | #252923 | text, rules, primary buttons |
| carbon | #2B3A86 | handwritten amounts, links |
| carbon copy | #F2C9CF | duplicate sheet under the pad |
| bill red | #A33A2F | printed bill numbers, udhaar stamp |
| leaf | #3F6347 | money in, saved stamp |

## Motion

Expression changes 200 ms ease-out (transform). Stamp lands 260 ms. Blink/glance rare. Everything off under reduced motion.

## Onboarding

Four skippable steps (Back / Skip on every step): language → shop name → how a पर्ची works → microphone permission explained before the browser asks.
