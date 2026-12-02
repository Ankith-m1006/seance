# Bugfix Requirements Document

## Introduction

The death-mask hook only reacts when a retirement notice is saved by hand in `watch/notices/*.md`. Nobody sees a provider's deprecation announcement until someone copies it into that folder, so a retirement is caught late or not at all. Séance must read the providers' own deprecation pages (OpenAI, Anthropic, Google Gemini), keep only the lines about watched models, and save them as notice files so the existing hook fires on the day of the announcement. The hook itself does not change.

Bug condition: a provider has published a deprecation notice for a model in `watch/models.json`, and no notice file under `watch/notices/` contains it because no one saved it by hand.

## Bug Analysis

### Current Behavior (Defect)

1.1 WHEN a provider publishes a retirement of a watched model on its deprecation page and nobody saves a notice by hand THEN the system never sees it and the death-mask hook does not fire
1.2 WHEN the user runs `npm run watch -- fetch` THEN the system rejects it as an unknown command and prints the usage text
1.3 WHEN `watch/feeds.json` is looked up THEN the system has no list of provider feeds (provider name and URL) to read

### Expected Behavior (Correct)

2.1 WHEN a provider's deprecation page names a watched model in a retirement line and the user runs `npm run watch -- fetch` THEN the system SHALL save that line in `watch/notices/feed-<provider>.md`, which triggers the existing death-mask hook without any change to the hook
2.2 WHEN the user runs `npm run watch -- fetch` THEN the system SHALL download every feed listed in `watch/feeds.json`, which initially lists OpenAI (https://platform.openai.com/docs/deprecations), Anthropic (https://docs.anthropic.com/en/docs/about-claude/model-deprecations) and Google Gemini (https://ai.google.dev/gemini-api/docs/deprecations)
2.3 WHEN a downloaded page is HTML THEN the system SHALL convert it to plain text lines with tags, scripts and styles removed, one sentence or table row per line, and entities decoded, where line breaks in the HTML source never split output lines (only tags and sentence ends do)
2.4 WHEN the plain text lines are filtered THEN the system SHALL keep only lines that name a model from `watch/models.json`, using the same matching as `findDeprecations` in `src/core/mask.ts` (so `gpt-4o` never matches inside `gpt-4o-mini`)
2.5 WHEN a feed file is written THEN the system SHALL put the source URL and the fetch date at the top, followed by the kept lines
2.6 WHEN the kept lines of a feed are identical to those already in its notice file, ignoring the fetch date, THEN the system SHALL leave the file untouched, so the hook does not fire on every run
2.7 WHEN a feed times out, answers with a non-200 status, or returns an empty page THEN the system SHALL report that feed and skip it, and SHALL NOT delete or empty its existing notice file
2.8 WHEN `npm run watch -- fetch` finishes THEN the system SHALL exit 0 if at least one feed was fetched successfully (written or unchanged) and exit 1 if every feed was skipped or failed
2.9 WHEN a page loads (200, non-empty) but no line names a watched model THEN the system SHALL report the feed as "no matching lines", SHALL NOT overwrite or empty an existing notice file, and SHALL count the feed as skipped, unless no notice file exists yet, in which case it SHALL write the file (header only) and count the feed as fetched
2.10 WHEN a line names a watched model followed by whitespace and a variant word (`mini`, `nano`, `pro`, `turbo`, `max`, `lite`, `plus`, case-insensitive), such as the display name "GPT-4o mini" with `gpt-4o` watched, THEN `findDeprecations` SHALL NOT treat that as a match for the watched model, while still matching a watched model that is itself the variant (e.g. `gpt-4o-mini` or `gpt-4o mini` when that exact name is watched)
2.11 WHEN `findDeprecations` picks the retirement date from a line THEN it SHALL ignore ISO dates that are part of a model ID (e.g. `2024-08-06` in `gpt-4o-2024-08-06`), SHALL parse short-month dates ("Jan 14, 2027", "Sept 3, 2026", with or without a trailing period after the month) and return them normalised to the full-month form ("January 14, 2027", "September 3, 2026"), and SHALL return full-month and standalone ISO dates in exactly the format it returns today
2.12 WHEN a line names a watched model followed immediately by a dated snapshot suffix `-YYYY-MM-DD` (e.g. `gpt-4o-mini-2024-07-18` with `gpt-4o-mini` watched, or `gpt-4.1-mini-2025-04-14` with `gpt-4.1-mini` watched) THEN `findDeprecations` SHALL treat it as a match for that model, while the `-` guard otherwise stays: `gpt-4o` SHALL NOT match inside `gpt-4o-mini` or `gpt-4o-mini-2024-07-18`, and SHALL NOT match `gpt-4o-audio` and similar, and the date inside the ID SHALL NOT be used as the retirement date (2.11)
2.13 WHEN a model call made by `npm run watch -- mask` or `drift` fails (non-ok HTTP response, timeout or network error) THEN the system SHALL print the cause once per distinct failure per run with a count, not once per probe: `HTTP <status> <error code>` plus the error type when present (e.g. `HTTP 429 insufficient_quota`), `HTTP <status>` when the body has no error code or is not JSON, and a timeout or network reason when there is no status. The printed text SHALL NEVER contain `OPENAI_API_KEY`, the Authorization header or any `sk-` style token, even if the error body echoes one. The existing exit codes and the "Only N% of the probes got a reply" message SHALL stay as they are

### Unchanged Behavior (Regression Prevention)

3.1 WHEN a notice file is saved by hand in `watch/notices/` THEN the system SHALL CONTINUE TO run the death-mask hook on it exactly as before
3.2 WHEN the user runs `npm run watch -- deprecations`, `mask <model>` or `drift` THEN the system SHALL CONTINUE TO behave as before, including output and exit codes
3.3 WHEN an unknown command is given THEN the system SHALL CONTINUE TO print the usage text and exit 2
3.4 WHEN `findDeprecations` is given any text and model list THEN the system SHALL CONTINUE TO return the same results as before, EXCEPT for the variant-word matching, date picking and dated snapshot ID matching in 2.10–2.12 (and 2.13 changes only what is printed, not results or exit codes); `tests/mask.property.test.ts` SHALL CONTINUE TO pass unmodified
3.5 WHEN a feed succeeds and its filtered result has the same kept lines as the existing notice file THEN the system SHALL CONTINUE TO treat the fetch as successful and SHALL NOT report the feed as failed
