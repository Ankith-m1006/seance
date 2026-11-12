---
inclusion: always
---
# Structure

```
/.kiro            specs, hooks and steering (never gitignored)
/src              web app (React)
/src/core         parsing, PII scrubbing, persona extraction, scoring (pure, property-tested)
/src/hosts        ModelHost adapters (OpenAI, Bedrock)
/api              Vercel serverless functions
/tests            Vitest + fast-check property tests
/fixtures         synthetic chat exports for tests and the demo
```
