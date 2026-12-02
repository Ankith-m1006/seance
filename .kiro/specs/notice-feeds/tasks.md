# Implementation Plan

## Overview

Adds `npm run watch -- fetch` so provider deprecation pages are saved as `watch/notices/feed-<provider>.md`. Tasks follow the bug condition workflow: exploration test, preservation tests, fix, then final verification.

## Task Dependency Graph

```json
{
  "waves": [
    { "wave": 1, "tasks": ["1"] },
    { "wave": 2, "tasks": ["2"] },
    { "wave": 3, "tasks": ["3.1"] },
    { "wave": 4, "tasks": ["3.2"] },
    { "wave": 5, "tasks": ["3.3"] },
    { "wave": 6, "tasks": ["3.4", "3.5"] },
    { "wave": 7, "tasks": ["4"] },
    { "wave": 8, "tasks": ["5"] },
    { "wave": 9, "tasks": ["6"] },
    { "wave": 10, "tasks": ["7.1"] },
    { "wave": 11, "tasks": ["7.2"] },
    { "wave": 12, "tasks": ["7.3"] },
    { "wave": 13, "tasks": ["7.4"] },
    { "wave": 14, "tasks": ["8.1"] },
    { "wave": 15, "tasks": ["8.2"] },
    { "wave": 16, "tasks": ["8.3"] },
    { "wave": 17, "tasks": ["8.4"] },
    { "wave": 18, "tasks": ["9.1"] },
    { "wave": 19, "tasks": ["9.2"] },
    { "wave": 20, "tasks": ["9.3"] },
    { "wave": 21, "tasks": ["9.4"] },
    { "wave": 22, "tasks": ["10.1"] },
    { "wave": 23, "tasks": ["10.2"] },
    { "wave": 24, "tasks": ["10.3"] }
  ]
}
```

## Tasks

- [x] 1. Write bug condition exploration test
  - **Property 1: Bug Condition** - Retirement lines reach the notice file
  - **CRITICAL**: This test MUST FAIL on unfixed code. Failure confirms the bug exists.
  - **DO NOT attempt to fix the test or the code when it fails**
  - **GOAL**: Surface counterexamples showing the retirement line is never saved
  - Create synthetic fixtures `fixtures/feeds/openai.sample.html`, `anthropic.sample.html`, `gemini.sample.html` (tables, a script, a style, a comment, entities, a `gpt-4o` vs `gpt-4o-mini` case; no real page content or personal data)
  - Create `tests/feeds.property.test.ts` against the planned API from `src/core/feeds.ts` (`htmlToLines`, `filterLines`, `renderFeed`, `feedBody`, `decideFeed`, `exitCode`)
  - Scoped PBT: embed a known retirement line for a watched model in random HTML; assert `decideFeed(ok(html), models, null)` returns `write`, the line is in `lines`, and `renderFeed(url, date, lines)` starts with the URL and date
  - Fixture case: `filterLines(htmlToLines(openaiFixture), ['gpt-4o-mini'])` contains the retirement row
  - Prefix case: with models `['gpt-4o']`, a line naming only `gpt-4o-mini` is dropped
  - Run `npx vitest run tests/feeds.property.test.ts` on UNFIXED code
  - Run `npm run watch -- fetch` once and confirm it prints usage and exits 2
  - **EXPECTED OUTCOME**: Test FAILS (module and command are missing)
  - Document counterexamples (e.g. "`fetch` rejected as unknown command", "feeds module not found")
  - _Requirements: 1.1, 1.2, 1.3_

- [x] 2. Write preservation property tests (BEFORE implementing fix)
  - **Property 2: Preservation** - Existing behaviour unchanged
  - **IMPORTANT**: Follow observation-first methodology
  - Observe on UNFIXED code: `npm run watch -- bogus` prints usage and exits 2
  - Observe on UNFIXED code: `deprecations`, `mask <model>` and `drift` output and exit codes
  - Observe: `findDeprecations` results for sample texts and model lists
  - Write `tests/feeds.preservation.test.ts` with a frozen copy of the original `findDeprecations` embedded in the test; property: for arbitrary text and model list, `findDeprecations` equals the frozen copy
  - Add a test that an unknown command exits 2 with usage output and that a hand-saved file in `watch/notices/` is still found by `deprecations`
  - Confirm `tests/mask.property.test.ts` is unmodified and passes
  - Run tests on UNFIXED code
  - **EXPECTED OUTCOME**: Tests PASS (baseline behaviour to preserve)
  - _Requirements: 3.1, 3.2, 3.3, 3.4_

- [x] 3. Fix for missing provider notice feeds

  - [x] 3.1 Add pure module `src/core/feeds.ts`
    - Implement `htmlToLines`: remove script, style and comments with contents; turn block-closing tags and table cells into line or space breaks; strip remaining tags; decode entities (`amp lt gt quot apos nbsp`, decimal and hex numeric) after tag stripping and neutralise any decoded `<`; split into sentences and rows; collapse whitespace; drop empty lines
    - Implement `filterLines` using `findDeprecations` from `./mask` (not edited); dedupe, keep first-seen order
    - Implement `renderFeed` (`# Feed: <url>`, `Fetched: <date>`, blank line, kept lines, trailing newline) and `feedBody` (ignores header and date)
    - Implement `decideFeed` (failure or empty html: `failed`; zero kept: `no-match-skip` if a file exists, else `write` header only; same body: `unchanged`; else `write`) and `exitCode` (0 if any `write` or `unchanged`, else 1)
    - No IO, no new dependencies, strict TypeScript
    - _Bug_Condition: isBugCondition(input) where a page line satisfies findDeprecations(line, models) non-empty and no notice file contains it_
    - _Expected_Behavior: retirement line is in the body of `watch/feed-<provider>.md` with URL and date at top (design Property 1)_
    - _Preservation: `src/core/mask.ts`, the death-mask hook and `watch/models.json` are not edited_
    - _Requirements: 2.1, 2.3, 2.4, 2.5, 2.6, 2.7, 2.8, 2.9, 3.4, 3.5_

  - [x] 3.2 Add `watch/feeds.json` and the `fetch` command in `scripts/watch.ts`
    - Create `watch/feeds.json` with OpenAI, Anthropic and Google Gemini and the three URLs from requirement 2.2
    - Add `fetch` to dispatch and usage text; unknown commands still print usage and exit 2
    - Read `feeds.json` and `models.json`; if `feeds.json` is missing print a message and exit 1
    - Fetch each feed with `AbortController`, 20 s timeout, one attempt per run, plain `User-Agent`; map timeout, network error, non-200 and read errors to `{ ok: false, reason }`
    - Validate `provider` against `^[a-z0-9-]+$`; report and skip invalid feeds
    - Read existing `watch/notices/feed-<provider>.md`, call `decideFeed`, write only on `write` (after `mkdirSync`); print one status line per feed (`fetched`, `unchanged`, `no matching lines (skipped)`, `failed: <reason>`)
    - Make the fetch function injectable so tests run offline
    - Exit with `exitCode(decisions)`
    - Leave `deprecations`, `mask` and `drift` code paths untouched
    - _Bug_Condition: isBugCondition(input) from design_
    - _Expected_Behavior: expectedBehavior(result) from design_
    - _Preservation: Preservation Requirements from design_
    - _Requirements: 2.1, 2.2, 2.7, 2.8, 2.9, 3.1, 3.2, 3.3_

  - [x] 3.3 Complete property and unit tests
    - In `tests/feeds.property.test.ts` add properties P2 (no markup, script and style text absent), P3 (kept iff `findDeprecations` non-empty, `gpt-4o` vs `gpt-4o-mini`), P4 and P5 (idempotence, unchanged when only date differs, `write` when body differs), P6 (failures and zero-match never `write` with an existing file; no file and zero-match writes header only), P7 (`exitCode` over arbitrary lists including empty)
    - Unit tests: each fixture converts without tags and with entities decoded, one table row per line; `decideFeed` decision table; `feedBody` ignores header; provider validation rejects `../x` and names with spaces
    - Integration tests with injected fetch in a temp directory: three fixtures written, second run writes nothing (mtimes unchanged) and exits 0; all feeds timeout or 503 exits 1 with files intact; one zero-match feed with an existing file is untouched and exit is 0
    - _Requirements: 2.1, 2.3, 2.4, 2.5, 2.6, 2.7, 2.8, 2.9, 3.5_

  - [x] 3.4 Verify bug condition exploration test now passes
    - **Property 1: Expected Behavior** - Retirement lines reach the notice file
    - **IMPORTANT**: Re-run the SAME test from task 1. Do NOT write a new test.
    - Run `npx vitest run tests/feeds.property.test.ts`
    - **EXPECTED OUTCOME**: Test PASSES (confirms bug is fixed)
    - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.5_

  - [x] 3.5 Verify preservation tests still pass
    - **Property 2: Preservation** - Existing behaviour unchanged
    - **IMPORTANT**: Re-run the SAME tests from task 2. Do NOT write new tests.
    - Run `npx vitest run tests/feeds.preservation.test.ts tests/mask.property.test.ts`
    - Confirm the death-mask hook file is byte-identical to before (`git diff` on `.kiro/hooks`) and that a written feed file is found by `npm run watch -- deprecations`
    - **EXPECTED OUTCOME**: Tests PASS (no regressions)
    - _Requirements: 3.1, 3.2, 3.3, 3.4, 3.5_

- [x] 4. Checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [x] 5. Run the full test suite until clean
  - Run `npx vitest run`
  - Fix any failure in the code (not by weakening tests) and re-run until the whole suite passes with no failures
  - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 2.7, 2.8, 2.9, 3.1, 3.2, 3.3, 3.4, 3.5_

- [x] 6. Run the type check until clean
  - Run `npx tsc --noEmit -p .`
  - Fix any type error and re-run until it reports no errors
  - Re-run `npx vitest run` after any fix to confirm both commands are clean together
  - Do NOT commit; leave all changes uncommitted in the working tree
  - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 2.7, 2.8, 2.9, 3.1, 3.2, 3.3, 3.4, 3.5_

- [x] 7. Fix source-whitespace splitting in htmlToLines
  - A live run returned 0 lines from the OpenAI page: `htmlToLines` kept source newlines (e.g. between `</td>` and `<td>`) and split on them, so each cell became its own line and the model never shared a line with "Deprecated"
  - Fix chosen: whitespace only. Do NOT edit `src/core/mask.ts` in this task (the `findDeprecations` issues found afterwards are handled in task 8)

  - [x] 7.1 Add the multiline fixture and a failing test
    - Create synthetic `fixtures/feeds/openai-multiline.sample.html` mimicking the real layout: one `<td>` per source line, attributes on tags, `<strong>`, `<span>` and `<code>` inside cells, a "Deprecated" status cell, and rows for `gpt-4o`, `gpt-4o-mini` and `gpt-4.1`; no copied real text
    - Add a test that the row for `gpt-4o` comes out of `htmlToLines` as one line (model and "Deprecated" together) and that `filterLines` keeps it
    - Run on UNFIXED code. **EXPECTED OUTCOME**: Test FAILS
    - _Requirements: 2.3_

  - [x] 7.2 Implement the fix in `htmlToLines`
    - In `src/core/feeds.ts`, collapse all source whitespace (including `\r\n`) to single spaces BEFORE inserting tag-based line breaks, so one `<tr>` is one line
    - Only tags and sentence ends split lines; no other file changes
    - Re-run the test from 7.1. **EXPECTED OUTCOME**: Test PASSES
    - _Requirements: 2.3, 3.4_

  - [x] 7.3 Add whitespace-invariance property test
    - **Property 3: Preservation** - Source whitespace does not change output
    - For any generated table, inserting arbitrary whitespace and newlines (spaces, tabs, `\r\n`) between and inside tags does not change `htmlToLines` output
    - _Requirements: 2.3_

  - [x] 7.4 Run the full suite and type check until clean
    - Run `npx vitest run` and `npx tsc --noEmit -p .`; fix failures in code, not by weakening tests, and re-run until both are clean
    - Do NOT commit; leave all changes uncommitted in the working tree
    - _Requirements: 2.3, 3.4_

- [x] 8. Fix model-variant matching and date picking in findDeprecations
  - Runs after 7.4; it has its own final check in 8.4, so 7.3 and 7.4 stay valid as written
  - Edits to `src/core/mask.ts` are limited to `findDeprecations` and its regexes; the user approved this
  - Two live-page issues: (a) "GPT-4o mini" matches watched `gpt-4o`; (b) dates inside model IDs are taken as retirement dates and short-month dates are not parsed
  - Do NOT modify `tests/mask.property.test.ts`; it must still pass as is

  - [x] 8.1 Write property and unit tests that fail first
    - In `tests/feeds.property.test.ts` (or a new `tests/mask.variants.test.ts`) add, per design "Follow-up: findDeprecations fixes":
    - Variant words: for each of `mini nano pro turbo max lite plus` (random case, one or more whitespace), a retirement line naming `gpt-4o <variant>` with `gpt-4o` watched returns no match for `gpt-4o`; with `gpt-4o-mini` or `gpt-4o mini` itself watched it still matches
    - ID-embedded dates: a line with `gpt-4o-2024-08-06` and a standalone date returns the standalone date; with only the ID date, `date` is omitted
    - Short months: "Jan 14, 2027", "Sept 3, 2026", "Sep. 3, 2026" return "January 14, 2027", "September 3, 2026", "September 3, 2026"; full-month and standalone ISO output are unchanged
    - Multiline fixture: `fixtures/feeds/openai-multiline.sample.html` still passes through `htmlToLines` and `filterLines` (this test PASSES before and after)
    - Run `npx vitest run tests/feeds.property.test.ts` on UNFIXED code. **EXPECTED OUTCOME**: variant, ID-date and short-month tests FAIL; the multiline fixture test PASSES
    - _Requirements: 2.10, 2.11, 2.3_

  - [x] 8.2 Implement the fix in `findDeprecations`
    - In `src/core/mask.ts` add the negative lookahead for variant words to the model regex
    - Make the ISO pattern standalone only (no `-` or word character on either side)
    - Add a short-month pattern and abbreviation-to-full-name lookup; return `Month D, YYYY`; keep the order standalone ISO, full month, short month
    - Leave `RETIRE`, `REPLACEMENT` and the existing lookbehind and lookahead untouched
    - Re-run the tests from 8.1. **EXPECTED OUTCOME**: all PASS
    - _Bug_Condition: line names a watched model followed by whitespace and a variant word, or the picked date is an ID-embedded ISO date or an unparsed short-month date_
    - _Expected_Behavior: design "Follow-up: findDeprecations fixes" (a) and (b)_
    - _Preservation: all other inputs return the same results as before; `tests/mask.property.test.ts` unmodified_
    - _Requirements: 2.10, 2.11, 3.4_

  - [x] 8.3 Update the preservation test scope
    - **Property 2: Preservation** - findDeprecations unchanged outside (a) and (b)
    - In `tests/feeds.preservation.test.ts` restrict the frozen-copy property to inputs outside (a) and (b): exclude lines with a watched model followed by whitespace and a variant word, lines with an ISO date adjacent to `-` or a word character, and lines with a short-month date (or update the frozen copy to the new behaviour if the restriction cannot be expressed cleanly)
    - Keep the unknown-command and hand-saved-notice tests as they are
    - Run `npx vitest run tests/feeds.preservation.test.ts tests/mask.property.test.ts`. **EXPECTED OUTCOME**: PASS, with `tests/mask.property.test.ts` unmodified (check with `git diff --stat`)
    - _Requirements: 3.4_

  - [x] 8.4 Run the full suite and type check until clean
    - Run `npx vitest run` and `npx tsc --noEmit -p .`; fix failures in code, not by weakening tests, and re-run until both are clean
    - Do NOT commit; leave all changes uncommitted in the working tree
    - _Requirements: 2.3, 2.10, 2.11, 3.4_

- [x] 9. Match dated snapshot IDs in findDeprecations
  - Runs after 8.4; it has its own final check in 9.4, so earlier tasks stay valid as written
  - Live page rows "GPT-4o mini (gpt-4o-mini-2024-07-18) Deprecated" and "GPT-4.1 mini (gpt-4.1-mini-2025-04-14) Deprecated" were missed because the `-` guard rejects the ID
  - Edits to `src/core/mask.ts` are limited to `findDeprecations` and its regexes; the user approved this
  - Do NOT modify `tests/mask.property.test.ts`; it must still pass as is

  - [x] 9.1 Write tests that fail first
    - In `tests/feeds.property.test.ts` (or `tests/mask.variants.test.ts`) add, per design "Follow-up: findDeprecations fixes" (c):
    - Snapshot suffix: a retirement line naming `gpt-4o-mini-2024-07-18` matches watched `gpt-4o-mini`; `gpt-4.1-mini-2025-04-14` matches watched `gpt-4.1-mini`; the returned `date` is not the ID-embedded date
    - Guard: watched `gpt-4o` never matches a line naming only `gpt-4o-mini-2024-07-18` or `gpt-4o-mini`, and does not match `gpt-4o-audio`
    - Property over random model names and random valid `YYYY-MM-DD` dates: `<model>-<date>` matches `<model>`, never matches a watched model that is a strict prefix ending at a `-` boundary of `<model>`, and the date is never returned as `date`
    - Multiline fixture: add a "GPT-4o mini (<code>gpt-4o-mini-2024-07-18</code>)" style row with a "Deprecated" status cell to `fixtures/feeds/openai-multiline.sample.html` if no such row exists (synthetic text only), and test that `filterLines(htmlToLines(fixture), ['gpt-4o-mini'])` keeps that row and `filterLines(..., ['gpt-4o'])` does not
    - Run `npx vitest run tests/feeds.property.test.ts` on UNFIXED code. **EXPECTED OUTCOME**: snapshot-suffix, property and fixture-keeps-row tests FAIL; the guard tests PASS
    - _Requirements: 2.12, 2.11_

  - [x] 9.2 Implement the fix in `findDeprecations`
    - In `src/core/mask.ts` allow `-\d{4}-\d{2}-\d{2}` directly after the watched model, followed by the existing end guard (no word character, `-` or `.` after the date)
    - Leave the variant-word lookahead, `RETIRE`, `REPLACEMENT` and the date pickers untouched; the ID-embedded date must still not be picked as the date
    - Re-run the tests from 9.1. **EXPECTED OUTCOME**: all PASS
    - _Bug_Condition: line names a watched model immediately followed by `-YYYY-MM-DD`_
    - _Expected_Behavior: design "Follow-up: findDeprecations fixes" (c)_
    - _Preservation: all other inputs return the same results as before; `tests/mask.property.test.ts` unmodified_
    - _Requirements: 2.12, 3.4_

  - [x] 9.3 Extend the preservation test filter
    - **Property 2: Preservation** - findDeprecations unchanged outside (a), (b) and (c)
    - In `tests/feeds.preservation.test.ts` also exclude inputs where a watched model is immediately followed by `-YYYY-MM-DD` (2.12), alongside the existing 2.10 and 2.11 exclusions
    - Run `npx vitest run tests/feeds.preservation.test.ts tests/mask.property.test.ts`. **EXPECTED OUTCOME**: PASS, with `tests/mask.property.test.ts` unmodified (check with `git diff --stat`)
    - _Requirements: 3.4_

  - [x] 9.4 Run the full suite and type check until clean
    - Run `npx vitest run` and `npx tsc --noEmit -p .`; fix failures in code, not by weakening tests, and re-run until both are clean
    - Do NOT commit; leave all changes uncommitted in the working tree
    - _Requirements: 2.12, 3.4_

- [x] 10. Show the API error when model calls fail
  - Runs after 9.4; it has its own final check in 10.3, so earlier tasks stay valid as written
  - `replyOnce` in `scripts/watch.ts` turned every failed call into `null`, so a 429 `insufficient_quota` showed up as "Only 0% of the probes got a reply"
  - Print status and error code (and type) once per distinct failure with a count; never the key or Authorization header; exit codes and the 0%-probes message stay (design "Follow-up: visible API errors")

  - [x] 10.1 Write tests that fail first
    - Create `tests/apierror.test.ts` against the planned `describeApiError` and `tallyFailures` in `src/core/apierror.ts`; no network, no fetch
    - Unit: a 429 body `{"error":{"code":"insufficient_quota","type":"insufficient_quota"}}` gives a string starting `HTTP 429 insufficient_quota`
    - Unit: 401 with `invalid_api_key` gives `HTTP 401 invalid_api_key`; a body with a type but no code includes the type
    - Unit: non-JSON body (e.g. an HTML error page) gives `HTTP 502`; empty body gives `HTTP <status>`
    - Unit: no status with reason `timeout after 25s` gives that reason; a network error reason is passed through
    - Unit: `tallyFailures` of three identical and one different description gives two lines with counts 3 and 1
    - **Property 9: Redaction** - for arbitrary status, body and reason strings (generators that embed `sk-...` tokens and the key), the output never contains the key or `sk-` (case-insensitive)
    - Run `npx vitest run tests/apierror.test.ts` on UNFIXED code. **EXPECTED OUTCOME**: tests FAIL (module missing)
    - _Requirements: 2.13_

  - [x] 10.2 Implement the helper and use it in `watch.ts`
    - Create `src/core/apierror.ts` with `describeApiError` and `tallyFailures` (pure, strict TypeScript, no new dependency); redact `/sk-[\w-]*/gi` and an optional passed-in key from the final string
    - In `scripts/watch.ts`, on a non-ok response read the body text and call `describeApiError`; on timeout or network error pass a reason; push the result to a run-level list; still return `null`
    - After `replay` in `mask` and `drift`, print `tallyFailures(list)` to stderr before the existing messages; leave exit codes and the "Only N% of the probes got a reply" message unchanged
    - Never log the key, the Authorization header or the request headers
    - Re-run the tests from 10.1. **EXPECTED OUTCOME**: all PASS
    - _Bug_Condition: a model call fails (non-ok status, timeout or network error) and the cause is not printed_
    - _Expected_Behavior: design "Follow-up: visible API errors"_
    - _Preservation: exit codes, the 0%-probes message and all non-error output unchanged_
    - _Requirements: 2.13, 3.2_

  - [x] 10.3 Run the full suite and type check until clean
    - Run `npx vitest run` and `npx tsc --noEmit -p .`; fix failures in code, not by weakening tests, and re-run until both are clean
    - Do NOT commit; leave all changes uncommitted in the working tree
    - _Requirements: 2.13, 3.2_

## Notes

- Task 10 adds `src/core/apierror.ts` and edits only `replyOnce` and the `mask` and `drift` reporting in `scripts/watch.ts`.
- Tests never use the network. Use saved HTML under `fixtures/feeds/` or an injected fetch function.
- Do not edit the death-mask hook. Edit `src/core/mask.ts` only in tasks 8 and 9, and only `findDeprecations`.
- Do not commit. Leave all changes in the working tree.
