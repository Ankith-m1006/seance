---
inclusion: always
---
# Tech

- Language: TypeScript everywhere (strict mode).
- Web app: Vite + React, deployed on Vercel (free plan). API routes as Vercel serverless functions in /api.
- Models: provider adapters behind one interface (`ModelHost`): OpenAI first; Amazon Bedrock adapter planned. Keys only from environment variables, never committed.
- Property-based testing: fast-check, run with Vitest. Every behaviour rule in a persona spec maps to at least one property.
- Data: local-first. Uploaded exports are parsed and PII-scrubbed in the browser; only scrubbed text reaches the API.
- Commands: `npm run dev`, `npm test`, `npm run build`, `npm run typecheck`.

## Conventions
- Small pure functions for parsing, scrubbing and scoring so they are easy to property-test.
- Every model call has a timeout, a retry limit and a recorded cost estimate.
- No secrets, personal data or real chat logs in the repository. Test fixtures are synthetic.
