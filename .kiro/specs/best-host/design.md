# Design Document

`src/core/hosts.ts`: `PRICES` (USD per 1M tokens, checked date), `estTokens(text)`, `costPer1k(host, avgIn, avgOut)`, `combinedFidelity(ruleScore, style)`, `rankHosts(results)`, `bestValue(ranked)`, `saving(cost, originalCost)`. `src/hosts/HostsScreen.tsx` reuses `/api/port` per host (no tuning), then `compareFidelity` and `styleMatch`.

Testing (fast-check): cost is monotone in token counts and non-negative; ranking is sorted by fidelity then cost; best value has fidelity within 3 of the top and no cheaper host qualifies; saving is 0 when cost equals the original.
