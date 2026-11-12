---
inclusion: always
---
# Product: Séance

Séance brings a retired AI model's behaviour back to life on a model that is still available, and proves how close it got.

## Who it is for
- Teams whose support or product bot changed voice overnight when a model was deprecated.
- Writers and power users who relied on a model's style and lost it.
- Any AI product that faces several model deprecations a year and needs to keep its behaviour stable.

## Core flow
1. Upload a chat export or bot logs, or capture a model that is still alive ("death mask").
2. Extract the behaviour: tone, structure, rules, refusals.
3. Write it as a behaviour spec in EARS form (WHEN ... THE assistant SHALL ...).
4. Port it to a living model and tune it.
5. Prove the match: property-based tests for every rule, a blind A/B test and an automated judge, giving a fidelity score.
6. Rank living hosts by fidelity and cost.
7. Keep it alive: weekly drift checks, export as a Kiro steering file or a plain system prompt.

## Principles
- Never claim a perfect copy. Always show a measured fidelity score.
- Privacy first: personal data is scrubbed on the device before anything is uploaded.
- Business bot voice and personal writing style are the showcase cases. No romantic-companion framing.
