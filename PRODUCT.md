# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack

React + Vite progressive web app, built to static files and served by the existing Node server (`server/index.js`) on port 3000. Chosen by the user (30 Nov 2026) over Expo/React Native because judges run the repo with `docker compose up`.

## Users

Kirana, medical and general-store owners aged 25–65 in Tier 2/3 Indian towns, on inexpensive Android phones, recording entries between customers at a noisy counter, often one-handed and often not confident in English. Confirmed by the user.

## Product Purpose

Munshi (मुंशी) is a voice-first digital munim. The shopkeeper says what happened ("Ramesh ne 500 ka samaan udhaar liya"); Munshi turns it into a structured ledger entry, clarifies risky entries, saves clear standalone entries immediately, and answers questions from the saved ledger ("aaj kitni bikri hui?", "sabse zyada udhaar kiska hai?"). Success: a shopkeeper runs daily accounts by talking and trusts the numbers.

## Positioning

Speech is mapped into a real double-checked ledger: a language model proposes, deterministic code verifies (the amount must be heard, the customer must exist), the shopkeeper checks uncertain details, and only SQLite holds the truth. Works without any AI key on a rules engine.

## Operating Context

Busy shop counter, customers waiting, background noise, patchy internet. Recording and checking "where do I stand today" matter equally on the first screen (confirmed by the user). Hackathon constraints: public repo, `docker compose up` must start and show the main screen with no keys; key-dependent features show "key not set".

## Capabilities and Constraints

- Entry types: cash sale, credit sale (udhaar), collection (vasooli), expense, stock purchase; stock count/arrival.
- Review open bills and clarify risky entries before saving. Clear standalone entries save with Undo. idempotent saves (request_id); reversal and correction keep an audit trail.
- Questions answered from SQL: sales, compare with yesterday, customer balance and activity, debtors, collections, expenses, stock.
- Speech: browser speech recognition (no key) or Sarvam saaras:v4 (key). Understanding: rules (no key) or Claude Haiku 5.5 checked by rules (key).
- No profit figure (no cost-of-goods data). Item-wise reports cover sales with recorded products.
- Single shop, no login (prototype).

## Brand Commitments

- Name: Munshi / मुंशी (binding).
- Voice: Hindi-first, speaks like a trusted munim, plain Hindi/Hinglish, no jargon (binding).
- Trust over flash: clarity and honesty about uncertainty beat spectacle (binding).
- Mascot: head-only, black-and-white, hand-drawn munim with flat-top hair, square spectacles, triangular nose, curled moustache and a collar, after the user's reference image; six expressions (binding, from the user's master prompt).

## Evidence on Hand

Sample customers, stock and six weeks of entries are synthetic demo data, labelled "Sample" in the app. No real shops, testimonials, or usage numbers exist yet.

## Product Principles

1. Voice before complexity; typing and tapping always remain possible.
2. Trust before novelty: never show unconfirmed or unsynced money as saved.
3. Familiar shop language before accounting terms.
4. Clarity before density: today's money and udhaar first.
5. Accessible on cheap phones and for varied literacy.

## Accessibility & Inclusion

WCAG 2.2 AA target; large touch targets; Devanagari and Tamil must render correctly; reduced-motion respected; no meaning by colour alone.
