# Munshi audit — 10 Dec 2026

Run with ECC 2.2.3 (`ecc@ecc`, project scope) on branch `redesign-shadcn` at `49c0075`. Five passes:

- design-system: Mode 2 visual audit and Mode 3 slop check
- react-reviewer with click-path-audit
- a11y-architect with frontend-a11y
- security-reviewer with production-audit
- performance-optimizer with react-performance

Every finding was confirmed in code or at runtime; unconfirmed candidates were dropped. Tests pass 73/73 and the build is green. This replaces the 30 Nov audit of the old design (see git history).

**Verdict:** do not share the public demo link until the three items in P0 are fixed. Each is roughly 10 lines.

**Status (10 Dec 2026):** P0 and P1 are fixed, with regression tests for the crash, the spoofed header, cross-site writes and the offline-queue race (77/77 pass). P2–P4 are still open. Render's real `X-Forwarded-For` shape is unverified; with `MUNSHI_TRUSTED_PROXIES=1`, an extra proxy hop would make visitors share one limit (safe, but stricter).

## P0 — fix before sharing the link

1. **One URL crashes the server.**
   - Where: `server/index.js:68`.
   - What: `GET /%E0%A4%A` throws a URIError inside `decodeURIComponent`, outside any try/catch, and Node exits. Render restarts the container and the ephemeral SQLite loses every entry.
   - Reproduced: yes.
   - Fix: catch and return 400, and wrap the whole handler in a try/catch backstop.
2. **Spend limit is bypassable and has no global cap.**
   - Where: `server/index.js:203`, `server/index.js:208`.
   - What:
     - The rate limiter keys on the left-most `X-Forwarded-For` entry, which the client controls.
     - At 5000 keys the map is cleared, which resets everyone's counters.
     - There is no daily cap on Claude or Sarvam calls.
   - Fix: use the right-most proxy hop, evict only expired keys, and add a `MUNSHI_DAILY_PAID_CALLS` budget.
3. **CSRF on local and LAN installs.**
   - Where: `server/index.js:56-60`, `docker-compose.yml:14`.
   - What: a `text/plain` POST from any website is accepted. Compose defaults reset to on, so any page can wipe the ledger.
   - Fix: require `application/json` and reject a foreign `Origin`.

## P1 — bugs a shopkeeper will hit

| # | Where | What goes wrong | Fix |
|---|---|---|---|
| 4 | `Talk.jsx:24`, `App.jsx:410` | Tapping X while listening still saves what was said (`stop()` lets `onFinal` fire) | `abort()` on close; ignore `onFinal` when closed |
| 5 | `lib.js:65-77` | An entry queued while the offline queue is flushing is overwritten and lost | Merge with `queued()` at the end; drop only sent request_ids |
| 6 | `App.jsx:85` | `todayTx` has `limit=60`, so busy days give a wrong Close-the-day expected cash and a wrong Home split | No limit for one date, or use server totals |
| 7 | `Screens.jsx:286` | Double-tap on "Got money back" records the collection twice | Busy flag and a stable request_id |
| 8 | `App.jsx:323,369` | Edit from the toast turns a UPI sale into cash | Pass `mode: x.payment_mode` |
| 9 | `Sheets.jsx:179` | Any edit wipes per-item prices on the bill | Send `amount` only if changed |
| 10 | `Sheets.jsx:320` | Saving only the "warn below" value adds +1 stock | Post `quantity: 0` or the threshold only |
| 11 | `Talk.jsx:352` | A voice undo shows "Sale saved ₹500" on the Done screen | Use the `rev` kind and label for reverse cards |
| 12 | `App.jsx:251,310` | Voice "undo" retries an entry the Undo button already reversed | Mark the same object, or match by id |
| 13 | `App.jsx:376` | Undo of an edit drops `payment_mode`, `supplier` and `due_date` | Include them |
| 14 | `Sheets.jsx:110,186`, `Screens.jsx:293` | Touch, form and customer saves never queue offline | `enqueue` on `e.network` |
| 15 | `App.jsx:82` | Overlapping `refresh()` calls can land stale data last | Sequence ref; ignore stale responses |
| 16 | `ui.jsx:7` | `R()` rounds to whole rupees: "Short by ₹0" shows in red | Show paise when non-zero |
| 17 | `App.jsx:43` | "Larger text" does nothing: all 269 font sizes are px; verified 15px stays 15px | Move the type scale to rem tokens |

## P2 — accessibility (WCAG 2.2)

- **Talk overlay** (`Talk.jsx:45,90,369`):
  - No Escape, focus trap or focus return.
  - Content behind it stays tabbable.
  - Fix: one persistent dialog wrapper and `inert` on main and nav.
- **Sheet** (`ui.jsx:178`):
  - No focus trap.
  - Focus is restored to a removed node, because `autoFocus` runs before the effect.
  - Six sheets have no close button (`Sheets.jsx:126,190,337,365,387,414`).
  - Fix: add a labelled close button to the Sheet header.
- **Announcements:**
  - "Saved" is never announced, because live regions mount already filled (`Talk.jsx:97,372`).
  - The interim transcript is `aria-live` and talks over the user (`Talk.jsx:59`).
- **Focus ring:** `#17A86B` on paper is 2.8:1 (`styles.css:70`). Use forest on light backgrounds and lime on dark ones.
- **Pay buttons:** they look disabled but are still active when no amount is entered (`Sheets.jsx:134`).
- **Toasts:** they vanish after 6 s with Undo and 2.4 s without, and errors are not `role="alert"` (`ui.jsx:211`).
- **Targets under 44 px:**
  - segmented controls (40)
  - Switch (30)
  - "Hear it" (36)
  - "See all" (35)
  - the opening-cash edit button (~24)
  - the transcript speaker button (36)
- **Language:**
  - Tamil falls back to English with no `lang` marker.
  - Language names and demo phrases have no `lang` attribute.
- **Stepper:** values are not announced, and its labels are always English.

## P3 — performance (cheap Android phones, patchy data)

| # | Where | Cost | Fix |
|---|---|---|---|
| 1 | `server/index.js:72` | Every open re-downloads 545 KB JS and 39 KB CSS: `no-cache`, no ETag, no compression | Precompressed brotli/gzip; `immutable` on `/assets/*` |
| 2 | `public/sw.js` | No offline cold start: hashed assets and fonts not cached, API never cached, so `Loading` shows forever | Cache-first assets; keep last snapshot in IDB |
| 3 | `Screens.jsx:20` | `useRecent` pulls `limit=3000` all-time rows (~2 MB at scale), five callers, refetched after every save | Pass `from`/`to`; one shared 30-day cache, or aggregate endpoints |
| 4 | `index.html:12` | Google Fonts block render; Mukta loads 5 weights (~400 KB for Hindi) | Self-host, drop 400/500, preload 600/700 |
| 5 | Phosphor imports | 155 KB (28 % of the JS) for 55 icons | Local inline-SVG icon set |
| 6 | `App.jsx:82` | 5–6 requests per voice entry | Apply the POST response locally; refetch snapshot only |
| 7 | — | No code splitting | `React.lazy` for Sheets, Onboarding and secondary screens (precache them) |
| 8 | `App.jsx:63,443` | Every `bump()` re-renders the whole tree; `useCountUp` re-renders Home about 78 times | External store for the talk feed; leaf `<CountUp>` |
| 9 | `public/brand/` | 1424 px logos (98 KB and 74 KB) shown at 110 px | 3× WebP or SVG, about 5 KB each |

## P4 — design system (ECC design-system, Mode 2)

| Dimension | Score | Evidence |
|---|---|---|
| Colour consistency | 6 | 26 raw hex values in JSX outside the `@theme` tokens |
| Typography hierarchy | 5 | 23 distinct font sizes (11–60 px), all px |
| Spacing rhythm | 7 | Mostly the Tailwind scale; some arbitrary values |
| Component consistency | 6 | 16 distinct corner radii (3–36 px) |
| Responsive | 8 | No overflow at 320 px |
| Dark mode | n/a | None; acceptable for this product |
| Animation | 8 | Purposeful; reduced motion covered globally |
| Accessibility | 5 | See P2 |
| Information density | 8 | Clean screens; one job each |
| Polish | 7 | Empty, loading and error states exist; "Close the day" shows at 9 am with zero sales |

Slop check: clean. The gradients mean something (hero, night screens), and there is no purple-blue default and no glass for its own sake.

**Suggested design work:**

- A type scale of 6 rem steps (12, 14, 16, 20, 28, 44) as `--text-*` tokens.
- A radius scale of 4 steps (12, 20, 28, full).
- Move the 26 raw hex values into tokens.
- Show "Close the day" only after 5 pm or once there is at least one entry.

## Checked and clean

- SQL is parameterised everywhere.
- Static serving blocks path traversal.
- No CORS headers are sent.
- The service worker skips `/api/*`.
- Offline replay is idempotent.
- With no keys, the app runs rules-only and the paid routes return 503.
- Docker runs as a non-root user with a healthcheck.
- No secrets in git history; `npm audit` reports 0 vulnerabilities.
- Reduced motion is covered, and nav state uses `aria-current`.
- Money is always a word plus a colour.
- IST date maths and paise/rupee conversions are consistent.

## Not covered

- The live Render URL and its proxy behaviour.
- End-to-end runs on a real Android phone.
- A profiler trace.
- No ESLint config exists, so `react-hooks` rules are not enforced.
