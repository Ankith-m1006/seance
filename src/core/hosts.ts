// Spec best-host: where should the revived voice live? Fidelity first, then cost.

/**
 * USD per 1 million tokens (input, output). Requirement 2.2: one table, with the date it was checked.
 * Update these numbers from the providers' pricing pages before relying on the saving figures.
 */
export const PRICES_CHECKED = '2026-11-12 (list prices; verify before publishing)';
export const PRICES: Record<string, { input: number; output: number; label: string }> = {
  'gpt-4o': { input: 2.5, output: 10, label: 'GPT-4o (retired in ChatGPT)' },
  'gpt-4.1': { input: 2, output: 8, label: 'GPT-4.1' },
  'gpt-4.1-mini': { input: 0.4, output: 1.6, label: 'GPT-4.1 mini' },
  'gpt-4o-mini': { input: 0.15, output: 0.6, label: 'GPT-4o mini' },
};

/** Requirement 2.1: about 4 characters per token. */
export const estTokens = (text: string) => Math.ceil(text.length / 4);

/** Cost of 1,000 replies in USD for average prompt and reply sizes (tokens). Never decreases as either grows. */
export function costPer1k(host: string, avgIn: number, avgOut: number): number {
  const p = PRICES[host];
  if (!p) return NaN;
  return (1000 * (Math.max(0, avgIn) * p.input + Math.max(0, avgOut) * p.output)) / 1e6;
}

/** Requirement 2.4: percentage saved against the original model (0 when equal, negative when dearer). */
export function saving(cost: number, originalCost: number): number {
  if (!(originalCost > 0)) return 0;
  return Math.round((1 - cost / originalCost) * 1000) / 10 || 0; // || 0 turns -0 into 0
}

/** Requirement 1.2: rule score and style match, equal weight. */
export const combinedFidelity = (ruleScore: number, style: number) => Math.round(((ruleScore + style) / 2) * 10) / 10;

export interface HostResult {
  host: string;
  fidelity: number;
  cost: number;
  failed?: boolean;
}

/** Requirement 3.1: highest fidelity first, cheaper first on a tie; failed hosts are not ranked (1.3). */
export function rankHosts(results: HostResult[]): HostResult[] {
  return results.filter((r) => !r.failed && Number.isFinite(r.cost)).sort((a, b) => b.fidelity - a.fidelity || a.cost - b.cost);
}

export const VALUE_MARGIN = 3;

/** Requirement 3.2: the cheapest host whose fidelity is within 3 points of the best. */
export function bestValue(ranked: HostResult[]): HostResult | null {
  if (!ranked.length) return null;
  const top = ranked[0].fidelity;
  return ranked.filter((r) => r.fidelity >= top - VALUE_MARGIN).reduce((b, r) => (r.cost < b.cost ? r : b));
}
