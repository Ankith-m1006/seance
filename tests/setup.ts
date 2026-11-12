import fc from 'fast-check';
// More generated cases per property than the default 100 (set FC_RUNS to go further).
fc.configureGlobal({ numRuns: Number((globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env.FC_RUNS ?? 300) });
