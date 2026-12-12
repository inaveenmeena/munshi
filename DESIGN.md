# Design — Munshi v4 (forest and lime)

Source: the Munshi v4 Claude Design handoff (8 Dec 2026). It replaced every earlier direction; the old maroon, ivory and bahi-khata looks and the mascot rig are gone.

## World

A calm paper app (`#F3F4F0`) in one narrow phone column (max 480 px). Deep forest (`#0F3B2B`) carries the brand: the sales hero, primary buttons and the floating dark nav. Lime (`#C5F27A`) is the accent on dark: the mic ball, live states, "best" markers. Night screens (onboarding, the voice overlay, Day closed) use a forest radial gradient.

Money has its own colours so it never reads as brand. Each has a base, an ink for text, a tint for plates and a dot for dark backgrounds:

| Meaning | Base | Ink | Tint |
|---|---|---|---|
| Cash | `#17A86B` | `#0E6B43` | `#E2F5EB` |
| UPI | `#6E62F0` | `#4B3FC9` | `#ECEAFE` |
| Udhaar | `#FF6A3D` | `#C2410C` | `#FFEBE2` |
| Warning (stock) | `#F5B83D` | `#8A5A00` | — |

Text is ink `#0F1F17`; secondary text `#5C6459`. All tokens live in the `@theme` block of `web/src/styles.css`.

## Type

Inter (variable, optical sizing) for Latin text and all numbers (money uses `.num` tabular figures); Noto Sans Devanagari for Hindi; Noto Sans Tamil for Tamil. All ship inside the app via `@fontsource`, so they work offline. Smallest text is 12 px (nav labels); body copy starts at 14 px. Page titles 28–30 px extrabold with tight tracking; hero amounts 44–64 px bold with a smaller raised ₹.

## Parts

Everything is built from `web/src/ui.jsx`: Card, Rows, TopBar, PageTitle, BigMoney, PrimaryButton (forest, lime, white, ink, danger, soft), Pill, Segmented, Stepper, Switch, Avatar, Plate, Sheet, Field, Empty, CheckBurst, Orb and the Toaster. Icons are Phosphor (duotone for plates, bold for actions, fill for active nav).

## Screens

- **Home:** greeting, forest hero with today's total (count-up), live sparkline and the cash / UPI / udhaar split; "To collect" and "Running low" tiles; Close the day banner; today's entries.
- **Talk overlay:** Listening (orb, typing fallback when the mic is blocked) → Review (one slip per entry, asks only what is missing) → Done (check burst in the entry's money colour, Undo and Edit).
- **Khata:** peach hero with the amount to collect; customers with an age dot. Customer page has "Got money back" amounts at the bottom.
- **Stock:** items with a days-left ring worked out from the last 7 days of sales; order list with steppers and WhatsApp share; Suppliers shows stock spend.
- **Stats:** Today / Yesterday / Week, bar hero with "Hear it", mix donut, best sellers.
- **Close the day:** count notes and coins, compare with opening + cash in − cash out, then the night "Day closed" summary.

## Rules

- No confirm steps: clear entries save at once with Undo and Edit; Munshi asks only when unsure.
- Voice and Touch modes; the centre nav button is the mic or "+".
- Targets 44–48 px, contrast at least 4.5:1, reduced motion honoured.
- English first, then Hindi, Hinglish and Tamil.
- App icons: a lime circle with forest voice bars on forest green.
