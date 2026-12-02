# Séance

**Bring a retired AI model's behaviour back on a model you can still use, and measure how close you got.**

Built for Kiroween 2026 (category: Resurrection), spec-first with Kiro: eight specs, steering files, an agent hook and an MCP server config live in [`/.kiro`](.kiro).

## The problem

Models get retired. When one goes, every product and person that relied on its voice loses it overnight: support bots start sounding different, writers lose a style they had tuned for months. Today people rebuild by hand, with prompt packs and guesswork, and nobody can say how close the new version really is.

## What Séance does

1. **Import**: drop in a chat export (ChatGPT, JSON or CSV) or bot logs. Personal data (emails, phone numbers, links) is scrubbed **on your device** before anything leaves the browser.
2. **Read the behaviour**: Séance fingerprints how the old model wrote (length, structure, openings, endings, questions, lists, refusals) and writes it down as a behaviour spec in EARS form, the same format Kiro uses:
   `WHEN the user asks for steps, THE assistant SHALL answer with a numbered list.`
3. **Port and tune**: the spec becomes a system prompt for a living model. Séance replays the old prompts, measures each rule, and tunes the prompt where it falls short.
4. **Prove it**: three independent checks, never a single claim:
   - **Rule fidelity**: every measured rule is checked on every reply.
   - **Blind séance**: seeded A/B pairs (old vs new reply) for a person to guess, scored against chance with a binomial test.
   - **Blind judge**: an AI judge does the same blind test.
5. **Best host**: the same persona runs on several living models, ranked by fidelity and cost per 1,000 replies (for example, "same voice, 60% cheaper").
6. **Death mask and drift watch**: capture a model's behaviour while it still answers. A Kiro hook fires the capture when a retirement notice lands in `watch/notices/`. A weekly drift check flags when a provider quietly changes a model.
7. **Export**: as a Kiro steering file (so an old model's style lives inside Kiro) or as a plain system prompt for any provider.

Séance never claims a perfect copy. It shows a measured fidelity score.

## How Kiro was used

Honest note: the specs, steering and hook were written for Kiro and the work followed them task by task; much of the code for specs 1 to 7 was typed by an AI coding assistant (Claude Code) working from those specs. The eighth spec, `notice-feeds`, was written and implemented by Kiro's own agent through Kiro's spec workflow (2 Dec 2026, recorded).

| Kiro feature | Where | What it did |
|---|---|---|
| **Specs** (requirements, design, tasks) | [`.kiro/specs/`](.kiro/specs) | Eight specs, one per stage: `import-and-clean`, `persona-extraction`, `port-and-tune`, `fidelity-proof`, `best-host`, `death-mask-and-drift`, `mcp-server`, `notice-feeds`. Every feature was built task by task from its spec, one commit per spec. `notice-feeds` was written and implemented by Kiro's agent; run against the real provider pages it caught two bugs its own fixtures had hidden, and fixed them. |
| **Steering** | [`.kiro/steering/`](.kiro/steering) | `product.md`, `tech.md`, `structure.md` keep every session on the same product rules; `drift-watch.md` is a manual steering file (`/drift-watch`) for the weekly check. |
| **Agent hooks** | [`.kiro/hooks/death-mask-on-deprecation.json`](.kiro/hooks/death-mask-on-deprecation.json) | When a deprecation notice is saved, the agent finds the models it retires and takes their death masks while they still answer. |
| **Property-based tests** | [`tests/*.property.test.ts`](tests) | The specs' correctness properties became fast-check tests (132 tests, thousands of generated cases). They caught real bugs: two phone numbers merging into one leaked number, emails in links escaping the scrubber, an empty mask reported as "stable". |
| **MCP** | [`.kiro/settings/mcp.json`](.kiro/settings/mcp.json) | Séance's offline core as an MCP server (six tools), so Kiro's agent can scrub text, extract a persona or check drift without leaving the chat. |
| **EARS as product** | `src/core/persona.ts` | Kiro's own requirement format is the persona format: the recovered behaviour *is* a spec. |

## Run it

Requirements: Node 20+.

```bash
npm install
npm run dev          # the app at http://localhost:5173
npm test             # 132 tests, including the property-based ones
npm run build
```

The AI steps (tuning, the blind judge, live hosts) need an OpenAI key on the server side:

```bash
# .env.local (never committed)
OPENAI_API_KEY=...
```

Without a key, everything except those steps works, including import, scrubbing, fingerprinting, the EARS spec and rule fidelity.

Drift watch from the command line:

```bash
npm run watch -- fetch             # read the providers' deprecation pages (watch/feeds.json) into watch/notices/feed-*.md
npm run watch -- deprecations      # which watched models are being retired
npm run watch -- mask <model>      # take a death mask now
npm run watch -- drift             # compare today's behaviour with each saved mask
```

## Project layout

```
.kiro/          specs, steering, hooks (Kiro)
src/core/       parsing, scrubbing, fingerprint, persona (EARS), fidelity, proof, hosts, mask
src/*/          one screen per stage: import, persona, port, proof, hosts, mask
api/            serverless functions: port (tune), judge, judge-rules
scripts/watch.ts  death mask and drift CLI (used by the Kiro hook)
tests/          unit, end-to-end and property-based tests
fixtures/       synthetic chat exports (no real user data)
```

## Privacy

Exports are parsed and scrubbed in the browser. Only scrubbed text is ever sent to a model. The repository contains only synthetic fixtures.

## Licence

[MIT](LICENSE)

## Use Séance from your AI assistant (MCP)

Séance's offline core is also a Model Context Protocol server, so Kiro, Claude or Cursor can call it directly. Nothing leaves your machine and no API key is needed.

```bash
npm run mcp     # stdio MCP server
```

Kiro picks it up from `.kiro/settings/mcp.json`. Tools: `scrub_text`, `list_models`, `extract_persona`, `check_reply`, `find_deprecations`, `drift_check`. Built from its own Kiro spec (`.kiro/specs/mcp-server`), with property tests that the server gives exactly the same answers as the app (`tests/mcp.property.test.ts`).
