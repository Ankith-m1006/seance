# Requirements Document

## Introduction

Séance's checks (privacy scrub, persona extraction, rule checks, deprecation scan, drift) only run inside its web app or command line today. Teams that live in an AI coding assistant (Kiro, Claude, Cursor) should be able to ask for them directly. This feature exposes Séance's offline core as a **Model Context Protocol (MCP) server** over standard input/output, so any MCP client can call the tools without uploading a conversation history anywhere.

## Requirements

### Requirement 1: Speak MCP over stdio

**User Story:** As a developer, I want Séance to appear as a tool server in my AI assistant, so that I can use it without leaving my editor.

#### Acceptance Criteria

1. WHEN a client sends `initialize` THEN the server SHALL answer with its name, version, protocol version and a `tools` capability.
2. WHEN a client sends `tools/list` THEN the server SHALL list every tool with a name, a description and a JSON input schema.
3. WHEN a client sends a notification (no `id`) THEN the server SHALL NOT reply.
4. IF a request names an unknown method THEN the server SHALL return JSON-RPC error -32601.
5. THE server SHALL write only JSON-RPC messages to standard output, one per line.

### Requirement 2: Offline, private tools

**User Story:** As a team lead, I want the tools to run on my machine without sending my users' conversations anywhere, so that I can use them on real data.

#### Acceptance Criteria

1. THE tools SHALL make no network calls and need no API key.
2. THE server SHALL offer: `scrub_text` (remove emails, phone numbers, card numbers, IPs, links and given names), `list_models` (models found in a ChatGPT export, JSON or CSV), `extract_persona` (measured rules + system prompt + Kiro steering file from a model's replies), `check_reply` (which rules a reply passes), `find_deprecations` (retirement notices that name a watched model) and `drift_check` (a drift verdict for new replies against a saved death mask).
3. IF a tool's arguments are missing or the wrong type THEN the server SHALL return a tool result with `isError: true` and a plain message, and SHALL keep running.

### Requirement 3: Same answers as the app

**User Story:** As a user, I want the same result whether I use the app, the command line or my assistant.

#### Acceptance Criteria

1. EACH tool SHALL call the same tested core functions the app uses (`src/core`), not a copy.
2. FOR any text, `scrub_text` through the server SHALL equal `scrub()` from the core.
