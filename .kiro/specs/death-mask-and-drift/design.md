# Design Document

## Overview

Pure functions in `src/core/mask.ts` (probe choice, mask building, drift, deprecation scan), a screen in `src/mask/MaskScreen.tsx` that replays probes through the existing `/api/port`, and two Kiro hooks in `.kiro/hooks/`.

## Data

```ts
interface Mask {
  version: 1;
  model: string;          // host id used for the replay, e.g. gpt-4.1-mini
  capturedAt: string;     // ISO date
  system: string;         // the instructions the probes were replayed with
  probes: string[];
  replies: string[];      // first replay, aligned with probes ('' where it failed)
  ruleShares: Record<string, number>;
  noise: number;          // drift between the two capture replays (0..100)
}
interface DriftReport { drift: number; styleDrift: number; ruleDrift: number; verdict: 'stable' | 'watch' | 'drifted' | 'unchecked'; changed: { id: string; before: number; after: number }[] }
```

## Algorithms

- **pickProbes(messages, n = 12, seed)**: de-duplicate (trimmed), shuffle with the seeded `mulberry32` already used by the fidelity proof, take the first n. Deterministic (Req 1).
- **drift(maskReplies, replies, rules)**: style drift = 100 - `styleMatch` (already symmetric, 0..100); rule drift = 100 * mean |share_before - share_after| over measured rules either side followed (symmetric, unlike `compareFidelity`, because gaining a rule is also drift). drift = mean of the two, rounded to 0.1.
- **Noise floor**: the capture replays every probe twice; noise = drift(pass1, pass2). A temperature-0.7 model is never word-for-word identical, so the verdict compares a later check against this measured noise instead of against zero (Req 3.4).
- **verdict**: unchecked if fewer than half the probes answered; stable if drift <= noise + 5; drifted if drift > max(20, 2 * noise); otherwise watch.
- **findDeprecations(text, models)**: line by line, case-insensitive; a line counts only if it names a model and a retirement word; dates by two regexes.

## Hooks

- `.kiro/hooks/death-mask-on-deprecation.kiro.hook`: when `watch/models.json` or `watch/notices/*.md` changes, ask the agent to run the deprecation scan and take a mask for each newly reported model into `masks/`.
- `.kiro/hooks/drift-watch.kiro.hook`: user-triggered weekly check: replay every saved mask and write `masks/drift-report.md`.

## Correctness properties (fast-check)

1. pickProbes is deterministic, returns no duplicates, and returns min(n, unique) items, all from the input.
2. drift(x, x) = 0 and 0 <= drift <= 100 for any replies.
3. drift is symmetric in the two reply sets.
4. verdict is never "stable" when fewer than half the probes answered.
5. findDeprecations reports only lines with both a model and a retirement word.
