# Design Document

## Overview

`fingerprint(replies)` measures the voice; `deriveRules(fingerprint, replies)` turns strong habits into EARS rules with machine checks; `checkReply(rules, reply)` evaluates any reply; `toSteering(persona)` and `toSystemPrompt(persona)` export it. All of this is pure and runs in the browser. Situational "judged" rules come from `/api/judge-rules` (language model, scrubbed text only) and are kept separate.

## Components and Interfaces

- `fingerprint(replies: string[]): Fingerprint`
- `CHECKS`: a registry of pure checks keyed by type: `maxWords`, `minWords`, `endsWithQuestion`, `noList`, `usesList`, `noHeadings`, `noEmoji`, `maxExclamations`, `startsWithOneOf`.
- `deriveRules(fp, replies): Rule[]` builds candidate rules from the fingerprint, measures the pass share of each on the original replies, keeps those at 70% or above.
- `checkReply(rules, reply): { ruleId, pass }[]`
- `toSteering(persona)`, `toSystemPrompt(persona)`

## Data Models

```ts
interface Fingerprint { replies: number; medianWords: number; p90Words: number; questionEnding: number; listUse: number; headingUse: number; emojiPerReply: number; exclamationsPerReply: number; openers: { text: string; share: number }[] }
interface Check { type: CheckType; n?: number; words?: string[] }
interface Rule { id: string; ears: string; check?: Check; observed: number; kind: 'measured' | 'judged' }
interface Persona { model: string; fingerprint: Fingerprint; rules: Rule[] }
```

## Testing Strategy (fast-check)

- Fingerprint is deterministic and order-independent for shares and medians.
- Every derived rule's stored `observed` share equals its measured pass share on the source replies, and is at least 0.7.
- Checks are pure: same input, same result; `maxWords n` passes exactly the replies with at most n words.
- Export contains every rule's EARS text and valid steering front matter.
