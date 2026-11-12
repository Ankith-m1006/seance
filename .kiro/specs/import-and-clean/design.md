# Design Document

## Overview

Import and clean runs entirely in the browser. A file goes through three pure stages, each property-tested: parse, select, scrub. The output is a `Corpus` held in memory. Nothing is uploaded in this feature.

## Architecture

```
File -> detectFormat -> parseChatGPT | parseJsonArray | parseCsv -> Conversation[]
     -> listModels / selectModel(model) -> Exchange[] (context + reply)
     -> scrub(exchange, names) -> scrubbed Exchange[] + counts
     -> summarise -> Summary (shown in the UI)
```

All stages live in `src/core` as pure functions with no DOM or network access. The React UI in `src/import` wires the file input to these functions and renders the summary.

## Components and Interfaces

- `detectFormat(text, fileName)` returns `'chatgpt' | 'json-array' | 'csv' | 'unknown'`.
- `parseChatGPT(json)` walks each conversation's `mapping` tree from the root along `children`, in order, keeping `author.role`, the text of `content.parts` and `metadata.model_slug`.
- `parseJsonArray(json)` and `parseCsv(text)` return `Conversation[]`.
- `listModels(conversations)` returns `{ model, replies }[]`, most replies first.
- `selectModel(conversations, model)` returns `Exchange[]` where an exchange is `{ conversationId, context, reply }`.
- `scrub(text, names)` returns `{ text, counts }` with counts per PII type.
- `summarise(exchanges, counts, conversations)` returns the numbers shown to the user and the weak-persona flag.

## Data Models

```ts
type Role = 'user' | 'assistant' | 'system' | 'tool';
interface Message { role: Role; content: string; model?: string }
interface Conversation { id: string; title?: string; messages: Message[] }
interface Exchange { conversationId: string; context: string; reply: string }
type PiiType = 'EMAIL' | 'PHONE' | 'CARD' | 'IP' | 'URL' | 'NAME';
```

## Error Handling

- Unknown format: an `ImportError` listing the expected formats, shown in the UI; nothing is stored.
- Size limit: checked from `file.size` before reading, 50 MB.
- Malformed records inside a valid file are skipped and counted, never fatal.

## Testing Strategy

Vitest with fast-check properties:
- Parsing keeps message order and count for generated conversations.
- `selectModel` returns only replies of the chosen model, each with the preceding user message as context.
- Scrubbing is idempotent, leaves no generated email, phone, card, IP or URL in the output, leaves PII-free text unchanged, and counts exactly the injected items.
- Example tests on a small synthetic ChatGPT export in `/fixtures`.
