# Design Document

## Overview

`src/core/fidelity.ts` holds the pure parts: `ruleShares`, `compareFidelity`, `fallingShort`, `tunedPrompt`. `/api/port` (Vercel function) replays messages on the living model. `src/port/PortScreen.tsx` runs the loop: replay -> measure -> tune (max 2 rounds) -> show the best round.

## Components and Interfaces

- `ruleShares(rules, replies): Record<ruleId, number>` share of replies passing each measured rule.
- `compareFidelity(rules, original, ported): { perRule: {id, ears, original, ported}[], score }` with `score = 100 * mean(min(1, ported / original))` over rules with `original > 0`.
- `fallingShort(perRule, margin = 0.10)` rules where `ported < original - margin`.
- `tunedPrompt(persona, short, examples)` system prompt with an extra "Most important" section for the short rules and up to 3 example replies.
- `/api/port` POST `{ system, messages: string[], host }` -> `{ replies: (string | null)[] }`; one model call per message, timeout and failure per message (null).

## Testing Strategy

- fast-check: score of the originals against themselves is 100; score is within 0..100; replacing a ported reply with one that fails a superset of rules never raises the score; `fallingShort` never includes a rule that is at or above its original share.
- `tunedPrompt` contains every short rule's EARS text and at most 3 examples.
