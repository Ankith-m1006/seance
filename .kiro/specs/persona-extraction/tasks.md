# Implementation Plan

- [x] 1. Implement text helpers (word count, sentences, lists, headings, emoji, exclamations, opener) and `fingerprint`, with property tests
  - _Requirements: 1.1, 1.2, 1.3_
- [x] 2. Implement the check registry and `checkReply`, with property tests
  - _Requirements: 3.1, 3.2_
- [x] 3. Implement `deriveRules` (EARS text, observed share, 70% threshold), with property tests
  - _Requirements: 2.1, 2.2, 2.3, 3.3_
- [x] 4. Implement `toSteering` and `toSystemPrompt`, with tests
  - _Requirements: 4.1, 4.2_
- [x] 5. Add the persona screen after import: fingerprint, rules with pass shares, export buttons
  - _Requirements: 1.1, 2.1, 4.1, 4.2_
- [ ] 6. Add `/api/judge-rules` for situational rules from a language model (scrubbed text only), marked as judged
  - _Requirements: 2.4_
