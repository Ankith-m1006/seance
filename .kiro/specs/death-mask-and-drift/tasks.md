# Implementation Plan

- [x] 1. Probe choice, drift score, noise floor and verdict, with property tests
  - _Requirements: 1.1, 1.2, 1.3, 3.2, 3.3, 3.4, 3.5, 3.6_
- [x] 2. Mask building (two replays, fail-closed under half) and the deprecation scan, with property tests
  - _Requirements: 2.2, 2.3, 4.1, 4.2, 4.3_
- [x] 3. Death mask screen: take a mask (download JSON), check a saved mask (drift report)
  - _Requirements: 2.1, 2.4, 3.1, 3.5_
- [x] 4. Kiro hooks: death mask on a deprecation notice, weekly drift watch
  - _Requirements: 4.4_
