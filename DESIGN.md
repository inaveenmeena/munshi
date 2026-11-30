# Design — कोरा स्टूडियो (Kora Studio)

Direction chosen (30 Nov 2026): **Direction 04 · कोरा स्टूडियो (Kora Studio)** — Jaipur sandstone warmth meets calm Scandinavian fintech craft.

Mode: Operate. Generous limestone breathing room (`#FAF9F6`), soft sand grouping (`#EFECE4`), elevated white confirmation slips (`#FFFFFF`), unframed editorial Munshi (transparent PNG cut from `assets/munshi-source.png` by `scripts/make-mascot.py`), and a 68px bottom-center Terracotta Voice Orb.

## Type

| Role | Family | Use |
|---|---|---|
| Primary / Display | Noto Sans Devanagari 300–700 (Google Fonts, open licence) | All Hindi & Latin UI, hero figures (`tabular-nums`), slips |
| Printed numbering | IBM Plex Mono 500/600 | Bill numbers, date codes |
| Tamil | Noto Sans Tamil | Fallback for தமிழ் |

Scale (px): 13 · 15 · 17 · 20 · 24 · 32 · 48. Body 17/1.5. Tabular numerals aligned right.

## Space & Radii

4 px base. Gutter 18 px. Card radius 20 px, tile radius 14–16 px, buttons and mic orb 999 px pill. Hairline rules: `1px solid #DDD6C7`. Touch targets ≥ 48 px.

## Colour

| Token | Hex | Role |
|---|---|---|
| Limestone | `#FAF9F6` | Ground & sheet background |
| Sand | `#EFECE4` | Metric cards, input wells, secondary blocks |
| Surface | `#FFFFFF` | Elevated confirmation slips & lists |
| Stone Line | `#DDD6C7` | `1px` hairlines & borders |
| Obsidian | `#1C1B18` | Primary ink |
| Muted | `#5E5A52` | Secondary labels & timestamps |
| Terracotta / Ink | `#C85A32` / `#B54924` | Mic orb, primary CTA pills, udhaar |
| Indigo | `#273469` | Hero sales balance, analytics bars |
| Sage / Ink | `#4A7C59` / `#356343` | Cash in, delta pills, `दर्ज` stamp |

## Motion

200 ms ease-out expression changes; calm Terracotta breathing halo while listening (`1.6s`); 260 ms stamp settle; disabled under `prefers-reduced-motion: reduce`.
