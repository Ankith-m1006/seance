# Notice Feeds Bugfix Design

## Overview

The death-mask hook only fires when a retirement notice is saved by hand in `watch/notices/*.md`, so provider announcements are seen late. The fix adds `npm run watch -- fetch`. It downloads each provider deprecation page listed in `watch/feeds.json`, converts the HTML to plain lines, keeps only lines that `findDeprecations` accepts for a watched model, and writes them to `watch/notices/feed-<provider>.md`. The existing hook then fires on those files unchanged.

The fix is split in two. A pure module `src/core/feeds.ts` does HTML-to-lines, filtering, rendering, comparison and the per-feed decision. `scripts/watch.ts` does only the IO: reading config, fetching with a timeout, reading and writing files, and the exit code. No new dependencies. Tests never touch the network; they use saved HTML under `fixtures/`.

## Glossary

- **Bug_Condition (C)**: A provider has published a retirement of a model in `watch/models.json` and no file in `watch/notices/` contains it because nobody saved it by hand.
- **Property (P)**: After `fetch`, the retirement line is in `watch/notices/feed-<provider>.md`.
- **Preservation**: Behaviour of the hook, `deprecations`, `mask`, `drift`, usage/exit 2, and `findDeprecations` stays as before, except for the three `findDeprecations` fixes (a), (b) and (c) below.
- **feed**: An entry `{ provider, url }` in `watch/feeds.json`.
- **kept line**: A plain-text line for which `findDeprecations(line, models)` returns at least one result.
- **feed file**: `watch/notices/feed-<provider>.md`: a header (source URL, fetch date) followed by kept lines.
- **body**: The kept lines of a feed file, without the header.
- **FeedDecision**: The pure result of comparing a fetch outcome with the existing file: `write`, `unchanged`, `no-match-skip`, or `failed`.
- **findDeprecations**: Function in `src/core/mask.ts` that returns lines naming a watched model together with a retirement word. Changed only by (a), (b) and (c) in "Follow-up: findDeprecations fixes".
- **variant word**: One of `mini`, `nano`, `pro`, `turbo`, `max`, `lite`, `plus`.

## Bug Details

### Bug Condition

The bug manifests when a provider publishes a retirement for a watched model. No code reads provider pages, `watch/feeds.json` does not exist, and `watch.ts` rejects `fetch` as an unknown command (usage text, exit 2). The hook therefore never sees the announcement.

**Formal Specification:**
```
FUNCTION isBugCondition(input)
  INPUT: input of type { page: ProviderPage, models: string[], noticeFiles: NoticeFile[] }
  OUTPUT: boolean

  RETURN EXISTS line IN input.page.lines
           WHERE findDeprecations(line, input.models) IS NOT EMPTY
         AND NOT EXISTS file IN input.noticeFiles
           WHERE file.text CONTAINS line
END FUNCTION
```

### Examples

- OpenAI page has a table row "gpt-4o-mini ... deprecated, shutdown 2026-11-30 ... move to gpt-5-mini" and `gpt-4o-mini` is watched. Expected: the row is in `feed-openai.md`. Actual: nothing is saved, `fetch` prints usage.
- Page names `gpt-4o-mini` only and the watch list has `gpt-4o`. Expected: no match (same rule as `findDeprecations`). Actual (naive substring filter): false match.
- Page loads (200) but, after filtering, no line names a watched model, and `feed-anthropic.md` already holds two lines. Expected: report "no matching lines", leave the file, count the feed as skipped. Naive write would empty the file.
- Same page fetched twice with only the date changed. Expected: second run leaves the file untouched, the hook does not refire.
- Page loads, no matching lines, and no feed file exists yet. Expected: write a header-only file and count it as fetched.
- Timeout, HTTP 503, or empty body. Expected: report and skip; existing file kept.

## Expected Behavior

### Preservation Requirements

**Unchanged Behaviors:**
- A hand-saved `watch/notices/*.md` still triggers the death-mask hook as before. The hook file is not changed.
- `deprecations`, `mask <model>` and `drift` keep their output and exit codes.
- An unknown command prints the usage text and exits 2 (the usage text gains `fetch`).
- `findDeprecations` returns the same results as before for any input outside (a), (b) and (c) of "Follow-up: findDeprecations fixes". Inside (a), (b) and (c) it returns the corrected results.

**Scope:**
All inputs that are not a `fetch` run are unaffected. This includes:
- Hand-written notices
- The other three commands
- `watch/models.json`, `watch/deprecations.json` and `masks/` contents

## Hypothesized Root Cause

1. **Missing feature**: There is no code path that reads provider pages. This is the main cause.
2. **Missing configuration**: `watch/feeds.json` has no list of provider names and URLs.
3. **Missing command**: `watch.ts` dispatches only `deprecations`, `mask`, `drift`.
4. **Filter trap to avoid in the fix**: A fresh substring filter would break the `gpt-4o` vs `gpt-4o-mini` rule. Reusing `findDeprecations` avoids that.
5. **Write trap to avoid in the fix**: Writing on every run (the date changes) would refire the hook, and writing an empty result would erase a good file.

## Correctness Properties

Property 1: Bug Condition - Retirement lines reach the notice file

_For any_ page whose text contains a line L and watched model list M where `findDeprecations(L, M)` is non-empty, the fixed feed pipeline SHALL include L in the body of the feed file it writes, and the file SHALL start with the source URL and the fetch date.

**Validates: Requirements 2.1, 2.3, 2.4, 2.5**

Property 2: Bug Condition - Output contains no markup

_For any_ HTML input (including scripts, styles, comments, nested and malformed tags, and entities), every line returned by `htmlToLines` SHALL contain no tag (no match of `<[a-zA-Z/!]`), and the text of `<script>` and `<style>` elements SHALL NOT appear in the output.

**Validates: Requirements 2.3**

Property 3: Bug Condition - Every kept line names a watched model

_For any_ line list and model list, every line returned by `filterLines` SHALL satisfy `findDeprecations(line, models).length > 0`, and a line is dropped if and only if that is false. In particular `gpt-4o` never keeps a line that only names `gpt-4o-mini`.

**Validates: Requirements 2.4**

Property 4: Bug Condition - Idempotence

_For any_ HTML, model list, URL and date, running the pipeline on the file it produced (same HTML, any later date) SHALL give decision `unchanged`, so the file on disk is byte-identical after the second run. Also `filterLines(filterLines(x)) = filterLines(x)` and `htmlToLines(html)` is stable when its own output is wrapped as text and run again.

**Validates: Requirements 2.6**

Property 5: Bug Condition - Unchanged content is not rewritten

_For any_ existing feed file and fetch outcome whose kept lines equal the file's body, regardless of the fetch date in the header, `decideFeed` SHALL return `unchanged` (no write). When the kept lines differ and are non-empty, it SHALL return `write`.

**Validates: Requirements 2.6**

Property 6: Bug Condition - Failures and empty matches never destroy a file

_For any_ existing feed file and any fetch outcome that is a failure (timeout, non-200, empty body) or a 200 with zero kept lines, `decideFeed` SHALL NOT return `write`. A failure returns `failed`; zero kept lines returns `no-match-skip` when a file exists. When no file exists, zero kept lines returns `write` (header only) and a failure returns `failed`.

**Validates: Requirements 2.7, 2.9**

Property 7: Bug Condition - Exit code

_For any_ list of per-feed decisions, `exitCode` SHALL return 0 if at least one is `write` or `unchanged`, and 1 otherwise (all `failed` or `no-match-skip`, including the empty list).

**Validates: Requirements 2.2, 2.8**

Property 8: Preservation - Existing behaviour unchanged

_For any_ text and model list outside (a), (b) and (c) of the follow-up section, `findDeprecations` SHALL return the same results as before the fix (the frozen-copy property is restricted to those inputs, and `tests/mask.property.test.ts` still passes unmodified). For any command other than `fetch`, `watch.ts` SHALL produce the same output and exit code as before, and an unknown command SHALL still exit 2.

**Validates: Requirements 3.1, 3.2, 3.3, 3.4, 3.5**

## Fix Implementation

### Changes Required

**File**: `src/core/feeds.ts` (new, pure, no IO, no new dependency)

```
type Outcome = { ok: true; html: string } | { ok: false; reason: string }
type FeedDecision = 'write' | 'unchanged' | 'no-match-skip' | 'failed'

htmlToLines(html): string[]
filterLines(lines, models): string[]
renderFeed(url, date, lines): string
feedBody(fileText): string[]
decideFeed(outcome, models, existing: string | null): { decision: FeedDecision; lines: string[] }
exitCode(decisions): 0 | 1
```

**Specific Changes**:
1. **`htmlToLines`**: Remove `<script>`, `<style>` and comments (with contents), turn block-closing tags (`</p>`, `</tr>`, `</li>`, `<br>`, headings, `</div>`) and table cells into line or space breaks, strip all remaining tags, decode entities (named: `amp lt gt quot apos nbsp`; numeric decimal and hex), then split into sentences and rows, collapse whitespace, trim, drop empty lines. Entity decoding runs after tag stripping, and decoded `<` is replaced so output never holds a tag. Property 2 guards this ordering. Before any tag-based break is inserted, all source whitespace (including `\r\n`) is collapsed to single spaces, so line breaks in the HTML source never split output lines; only tags and sentence ends do, and one `<tr>` yields one line.
2. **`filterLines`**: Keep a line when `findDeprecations(line, models).length > 0`. Drop duplicates, keep first-seen order. Imports `findDeprecations` from `./mask`.
3. **`renderFeed`**: `# Feed: <url>`, `Fetched: <date>`, a blank line, then one kept line per line, ending in a newline. The header is two fixed-prefix lines so `feedBody` can ignore it.
4. **`feedBody`**: Skip the header and blank line, return the remaining non-empty lines. The date is never part of the comparison.
5. **`decideFeed`**: Failed outcome or empty `html` (after trim) gives `failed`. Otherwise compute kept lines. Zero kept: `no-match-skip` if `existing !== null`, else `write` with no lines. Non-zero kept: `unchanged` if equal to `feedBody(existing)`, else `write`.
6. **`exitCode`**: 0 if any decision is `write` or `unchanged`, else 1.

**File**: `scripts/watch.ts` (IO only; existing commands untouched)

1. Add `fetch` to the dispatch and to the usage text. Unknown commands still exit 2.
2. Read `watch/feeds.json` (`[{ provider, url }]`) and `watch/models.json`. If `feeds.json` is missing, print a message and exit 1.
3. For each feed, fetch with `AbortController` and a 20 s timeout, no retry loop beyond one attempt per run (the next run retries). Map timeout, network error, non-200 and read errors to `{ ok: false, reason }`. Send a plain `User-Agent`.
4. Read the existing `watch/notices/feed-<provider>.md` if present, call `decideFeed`, and act: `write` writes `renderFeed(url, today, lines)` after `mkdirSync` of the folder; other decisions write nothing. Print one line per feed: `fetched`, `unchanged`, `no matching lines (skipped)` or `failed: <reason>`.
5. `provider` is used in a file name, so it is validated against `^[a-z0-9-]+$` and a feed with any other value is reported and skipped.
6. Exit with `exitCode(decisions)`.

**File**: `watch/feeds.json` (new): OpenAI, Anthropic and Google Gemini with the three URLs from requirement 2.2.

**File**: `fixtures/feeds/*.html` (new, synthetic): `openai.sample.html`, `anthropic.sample.html`, `gemini.sample.html` with tables, a script, a style, a comment, entities and a `gpt-4o` vs `gpt-4o-mini` case. No real page content or personal data.

**Not changed**: the death-mask hook, `watch/models.json`. `src/core/mask.ts` is changed only as described in the next section.

### Follow-up: findDeprecations fixes

Running against the live OpenAI page (rows now one line each) showed three defects in `findDeprecations` in `src/core/mask.ts`. The change is limited to that function and its regexes.

**(a) Variant display names.** A line "GPT-4o mini ... deprecated" matched watched model `gpt-4o`, because the model regex is only blocked by a following word character, `-` or `.`. New rule: a watched model followed by whitespace and a variant word is not a match for that model. The model regex gets a negative lookahead `(?!\s+(?:mini|nano|pro|turbo|max|lite|plus)\b)` (case-insensitive). A watched model that itself ends in the variant (`gpt-4o-mini`) is unaffected because its own text is part of the pattern. All existing lookbehind and lookahead rules stay.

**(b) Date picking.** Two changes in how the date is chosen:
- An ISO date that is part of a model ID (preceded by `-` or a word character plus `-`, as in `gpt-4o-2024-08-06`) is not a retirement date. The ISO pattern gets a lookbehind `(?<![\w-])` and a lookahead `(?![\w-])` so only standalone ISO dates qualify. Standalone ISO dates are returned as today.
- Short-month dates ("Jan 14, 2027", "Sept 3, 2026", also "Sep." with a period) are matched with a second pattern over the abbreviations `Jan Feb Mar Apr Jun Jul Aug Sep Sept Oct Nov Dec` (`May` is already a full name). A small lookup maps each abbreviation to the full month name and the result is returned in the existing form `Month D, YYYY` ("January 14, 2027"). Full-month dates keep their current output unchanged. Order of preference stays: standalone ISO, then full month, then short month. If an ID-embedded ISO date is the only date on the line, `date` is omitted.

**(c) Dated snapshot IDs.** The live OpenAI page rows "GPT-4o mini (gpt-4o-mini-2024-07-18) Deprecated" and "GPT-4.1 mini (gpt-4.1-mini-2025-04-14) Deprecated" were missed: with `gpt-4o-mini` and `gpt-4.1-mini` watched, the `-` guard rejected the ID because a `-` follows the model. New rule: a watched model followed immediately by `-YYYY-MM-DD` (a dated snapshot suffix, digits only, not followed by a word character or `-`) is a match for that model. The model regex's trailing guard gets an alternative that allows `-\d{4}-\d{2}-\d{2}` before the `(?![\w-])`-style check. Everything else about the `-` guard stays: `gpt-4o` never matches inside `gpt-4o-mini` or `gpt-4o-mini-2024-07-18`, and `gpt-4o` does not match `gpt-4o-audio` or similar. The ID-embedded date is still never used as the retirement date (requirement 2.11 and (b) above). Because (a) only blocks a variant word after whitespace, it does not interact with (c).

**Preservation scope.** `tests/feeds.preservation.test.ts` compares `findDeprecations` with a frozen copy of the original. Inputs inside (a), (b) or (c) now legitimately differ, so the property is restricted to inputs outside them: the arbitrary text generator excludes lines in which a watched model is followed by whitespace and a variant word, lines containing an ISO date adjacent to `-` or a word character, lines containing a short-month date, and lines in which a watched model is immediately followed by `-YYYY-MM-DD`. Any alternative that updates the frozen copy to the new behaviour is acceptable only if the restriction cannot be expressed cleanly. `tests/mask.property.test.ts` must still pass unmodified; if it fails, the fix is wrong, not the test.

**Tests added.** In the feeds tests: variant words (each of the seven, mixed case) do not match the base model but still match when the variant is itself the watched model; ID-embedded ISO dates are never returned as `date`; short-month dates are parsed and normalised, full-month and standalone ISO output is unchanged; and the multiline OpenAI fixture still passes through `htmlToLines` and `filterLines`. For (c): a watched model followed by `-YYYY-MM-DD` matches; `gpt-4o` never matches `gpt-4o-mini-YYYY-MM-DD`; a property over random models and dates; and the multiline fixture keeps a "GPT-4o mini (`gpt-4o-mini-2024-07-18`)" row for watched `gpt-4o-mini`.

### Follow-up: visible API errors

In `scripts/watch.ts`, `replyOnce` turns every failed OpenAI call (non-ok response, timeout, network error) into `null`. `mask` then reported "Only 0% of the probes got a reply" when the real cause was HTTP 429 `insufficient_quota`. The cause is now printed.

**Pure helper** `src/core/apierror.ts` (no IO, no network):

```
describeApiError(input: { status?: number; body?: string; reason?: string }): string
tallyFailures(descriptions: string[]): string[]   // one "<count>x <description>" line per distinct description
```

- `describeApiError` with a status: parse `body` as JSON and read `error.code` and `error.type`. Output `HTTP <status> <code>` and ` (<type>)` when a type exists and differs from the code. No code: `HTTP <status>` plus the type if present. Non-JSON or empty body: `HTTP <status>`. No status: the `reason` (`timeout after 25s`, or the network error message).
- Redaction runs on the final string: every match of `/sk-[\w-]*/gi` becomes `[redacted]`. The helper never receives the Authorization header. The key value itself, if the body echoes it, is also replaced when passed as an optional second argument.
- Only the code, type and status are taken from the body, never the free-text `message`, so a body that echoes the key has less chance of leaking; the redaction is the second guard.

**`watch.ts`**: `replyOnce` records `describeApiError(...)` in a run-level list on failure and still returns `null`. After `replay`, `mask` and `drift` print `tallyFailures(list)` to stderr, then the existing messages and exit codes follow unchanged. Tests call the helper directly and never touch the network.

**Property 9**: For any status, body (arbitrary strings, including ones containing `sk-` tokens or the key) and reason, `describeApiError` output contains neither the key nor `sk-` (case-insensitive). **Validates: 2.13**

## Testing Strategy

### Validation Approach

First show on the current code that `fetch` does not exist and the retirement line is not saved. Then verify the fix on bug inputs and check that other inputs are unchanged. All tests are offline: IO is not exercised by property tests, and any test of the script path passes saved HTML through `decideFeed` or a stubbed fetch function.

### Exploratory Bug Condition Checking

**Goal**: Surface counterexamples before the fix.

**Test Plan**: Write tests in `tests/feeds.property.test.ts` against the planned API and a saved fixture. Run before implementing `feeds.ts`; they fail because the module and command are missing. Then run `npm run watch -- fetch` once to confirm usage text and exit 2.

**Test Cases**:
1. **Fixture retirement line**: `filterLines(htmlToLines(openaiFixture), ['gpt-4o-mini'])` contains the retirement row (fails on unfixed code).
2. **Command exists**: `watch.ts fetch` does not print usage (fails on unfixed code).
3. **Prefix model**: With models `['gpt-4o']`, a line naming only `gpt-4o-mini` is dropped (may fail with a naive filter).
4. **Zero-match page**: A 200 page with no matching lines and an existing file does not produce `write`.

**Expected Counterexamples**:
- Retirement row absent from any notice file; `fetch` rejected as unknown.
- Possible causes: missing module, missing command, missing feed list.

### Fix Checking

**Goal**: For all bug inputs, the retirement line reaches the feed file.

**Pseudocode:**
```
FOR ALL input WHERE isBugCondition(input) DO
  { decision, lines } := decideFeed(ok(input.page.html), input.models, null)
  ASSERT decision = 'write'
     AND EVERY line IN input.page.lines WITH findDeprecations(line, models) NON-EMPTY IS IN lines
     AND renderFeed(url, date, lines) STARTS WITH url AND date
END FOR
```

### Preservation Checking

**Goal**: For all inputs that are not a `fetch` run, results equal the original.

**Pseudocode:**
```
FOR ALL input WHERE NOT isBugCondition(input) DO
  ASSERT findDeprecations_original(input) = findDeprecations_fixed(input)
  ASSERT watch(cmd != 'fetch')_original = watch(cmd != 'fetch')_fixed
END FOR
```

**Testing Approach**: Property-based testing, because it covers many texts and model lists for `findDeprecations` and many existing-file and outcome combinations for `decideFeed`.

**Test Plan**: Run the existing `tests/mask.property.test.ts` before and after; keep it unmodified. Observe usage text and exit 2 for an unknown command, then assert it after the fix.

**Test Cases**:
1. **findDeprecations unchanged**: The existing mask property tests pass without edits.
2. **Hand-saved notice**: A file in `watch/notices/` is still found by `deprecations`.
3. **Unknown command**: Usage text (now listing `fetch`) and exit 2.
4. **Unchanged content**: Same body with a different date gives `unchanged`.

### Unit Tests

- `htmlToLines` on each fixture: no tags, script/style text absent, entities decoded (`&amp;`, `&lt;`, `&#x27;`), one table row per line.
- `decideFeed` decision table: failure, empty body, zero match with and without a file, same body, changed body.
- `feedBody` ignores the header and date.
- `exitCode` for mixed decision lists and the empty list.
- Provider name validation rejects `../x` and names with spaces.

### Property-Based Tests

In `tests/feeds.property.test.ts` with fast-check (Vitest), one or more properties per correctness property:
- P2: arbitrary HTML built from tags, scripts, styles, comments, entities and random text: no line matches `<[a-zA-Z/!]`; script and style contents absent.
- P3: arbitrary lines and models: kept iff `findDeprecations` non-empty; `gpt-4o` vs `gpt-4o-mini` case generated explicitly.
- P1 and P4: generate a page by embedding a known retirement line in random HTML; the line is in the body; running `decideFeed` against the rendered file with a different date gives `unchanged`.
- P5: random body and two random dates: `unchanged`; random different body: `write`.
- P6: random existing file with failure or zero-match outcomes: never `write`; no existing file and zero-match: `write` with header only.
- P7: arbitrary decision lists.
- P8: arbitrary text and models: `findDeprecations` result equals a frozen copy of the original implementation embedded in the test.

### Integration Tests

- Run the script path with a stubbed fetch function (injected, no network) over the three fixtures in a temp directory: files written, second run writes nothing (file modification times unchanged), exit 0.
- All feeds stubbed as timeout or 503: exit 1, existing files intact.
- One feed zero-match with existing file, others fine: that file untouched, exit 0.
- Hook check by inspection: the hook file is byte-identical to before; a written feed file is found by `npm run watch -- deprecations`.
