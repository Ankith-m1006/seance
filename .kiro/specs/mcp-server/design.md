# Design Document

## Overview
A small, dependency-free MCP server. `src/mcp/server.ts` holds a pure `handle(message)` function (JSON-RPC in, JSON-RPC out or `null` for notifications) and the tool table; `scripts/mcp.ts` is a thin stdio loop around it (one JSON message per line). Keeping `handle` pure lets the property tests drive it without a process.

## Tools (all offline, all call src/core)
| Tool | Core function | Input |
|---|---|---|
| scrub_text | scrub | text, names? |
| list_models | parseFile + listModels | text, file_name? |
| extract_persona | extractPersona + toSystemPrompt + toSteering | model, replies[] |
| check_reply | checkReply | rules[], reply |
| find_deprecations | findDeprecations | text, models[] |
| drift_check | driftReport | mask, replies[] |

## Error handling
- Unknown method -> error -32601; invalid params -> tool result `isError: true` with a message; a thrown error inside a tool never crashes the loop.
- Notifications (no `id`) get no reply.

## Wiring into Kiro
`.kiro/settings/mcp.json` registers the server (`npx vite-node scripts/mcp.ts`), so Kiro's agent can call Séance tools in chat and in hooks.

## Testing
Unit tests for initialize / tools/list / unknown method / notification; a property test that `scrub_text` through `handle` equals `scrub()` for arbitrary strings; error-path tests for bad arguments.
