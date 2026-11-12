# Implementation Plan

- [x] 1. Set up the project: Vite + React + TypeScript, Vitest and fast-check, npm scripts (dev, test, typecheck, build)
  - _Requirements: all_
- [x] 2. Implement the data models and `detectFormat`
  - _Requirements: 1.1, 1.2, 1.3, 1.4_
- [x] 3. Implement `parseChatGPT` (mapping tree walk, order kept) with property tests
  - _Requirements: 1.1, 1.6_
- [x] 4. Implement `parseJsonArray` and `parseCsv` with property tests
  - _Requirements: 1.2, 1.3, 1.6_
- [x] 5. Implement `listModels` and `selectModel` (context = preceding user message, unknown model) with property tests
  - _Requirements: 2.1, 2.2, 2.3, 2.4_
- [x] 6. Implement `scrub` for EMAIL, PHONE, CARD (Luhn check), IP, URL and the private name list, with counts; properties: idempotent, no PII left, PII-free text unchanged, exact counts
  - _Requirements: 3.1, 3.2, 3.4, 3.5, 3.6_
- [x] 7. Implement `summarise` and the weak-persona warning
  - _Requirements: 4.1, 4.3_
- [x] 8. Build the import screen: file picker, 50 MB check, format errors, model chooser, name list, summary and 5-sample view, with no network calls
  - _Requirements: 1.4, 1.5, 2.1, 3.3, 4.1, 4.2_
- [x] 9. Add a synthetic ChatGPT export to /fixtures and an end-to-end test of the whole pipeline
  - _Requirements: all_
