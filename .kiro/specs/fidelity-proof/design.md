# Design Document

## Overview

Pure functions in `src/core/proof.ts`; one serverless function `/api/judge` for the AI judge; `src/proof/ProofScreen.tsx` for the blind game and the report.

## Components and Interfaces

- `makeBlindPairs(messages, originals, revived, seed): Pair[]` with `Pair = { message, a, b, original: 'a' | 'b' }`; order from a seeded PRNG (mulberry32) so the same seed gives the same test; exactly floor(n/2) or ceil(n/2) pairs have the original first.
- `scoreGuesses(pairs, guesses): { correct, n, accuracy, pChance, indistinguishable }`, `pChance = P(X >= correct)` for X ~ Binomial(n, 0.5); `indistinguishable = pChance > 0.05`.
- `styleVector(text): number[]`, `styleMatch(a: string[], b: string[]): number` = 100 * cosine similarity of the mean normalised vectors (clamped 0..100).
- `/api/judge` POST `{ voice, pairs: {message, a, b}[] }` -> `{ guesses: ('a'|'b')[] }` (strict JSON).

## Testing Strategy (fast-check)

- Same seed gives the same pairs; the original-first count is balanced.
- `pChance` is 1 for 0 correct, decreases as correct rises, is within 0..1.
- `styleMatch(x, x) = 100`, `styleMatch(x, y) = styleMatch(y, x)`, result within 0..100.
