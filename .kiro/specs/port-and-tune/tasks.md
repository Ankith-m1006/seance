# Implementation Plan

- [x] 1. Implement `ruleShares`, `compareFidelity` and `fallingShort` with property tests
  - _Requirements: 2.1, 2.2, 2.3, 2.4, 3.1_
- [x] 2. Implement `tunedPrompt` with tests
  - _Requirements: 3.2_
- [x] 3. Add `/api/port` (replay messages on the living model, per-message failure)
  - _Requirements: 1.1, 1.2, 1.3_
- [x] 4. Build the port screen: replay, measure, tune up to 2 rounds, keep the best, show per-rule table, score per round and the final instructions
  - _Requirements: 1.1, 2.1, 3.3, 3.4_
