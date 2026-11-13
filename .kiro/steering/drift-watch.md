---
inclusion: manual
---
# Drift watch (run weekly as /drift-watch)

Providers sometimes change a model behind the same name. Every saved death mask in `masks/` records how a model answered while we trusted it, and how much it varies on its own (its natural variation, the noise floor).

When this is invoked:

1. Run `npm run watch -- drift`. It replays every mask's probes on the same model with the same instructions and writes `masks/drift-report.md`. It needs OPENAI_API_KEY; if it is missing, stop and tell the user.
2. Read `masks/drift-report.md` and report each model with its verdict:
   - **stable**: within its own natural variation plus 5. Nothing to do.
   - **watch**: further than usual. Suggest checking again in a few days.
   - **drifted**: above 20 and above twice its natural variation. Name the rule that moved most, and suggest re-running the port-and-tune step (spec port-and-tune) on that model, then taking a new mask.
   - **unchecked**: fewer than half the probes were answered. Never call this stable; say the check must be repeated.
3. Do not edit or delete masks. A drifted mask is the evidence.

Why manual: Kiro IDE hooks fire on files the agent changes, and have no timer, so the weekly check is a steering file you run on purpose (`/drift-watch`), and `npm run watch -- drift` can also run from any scheduler.
