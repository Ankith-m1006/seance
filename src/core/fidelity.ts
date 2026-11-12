// Spec port-and-tune: measure how close a living model's replies are to the original, and tune the instructions.
import { runCheck, toSystemPrompt, type Persona, type Rule } from './persona';

export const SHORT_MARGIN = 0.1;
export const MAX_EXAMPLES = 3;

const measured = (rules: Rule[]) => rules.filter((r) => r.kind === 'measured' && r.check);

/** Share of replies passing each measured rule (Requirement 2.1). */
export function ruleShares(rules: Rule[], replies: string[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const r of measured(rules)) out[r.id] = replies.length ? replies.filter((x) => runCheck(r.check!, x)).length / replies.length : 0;
  return out;
}

export interface RuleFidelity {
  id: string;
  ears: string;
  original: number;
  ported: number;
}

/**
 * Requirement 2.2-2.4: a rule that passes as often as in the original counts in full, less counts in proportion.
 * score = 100 * mean(min(1, ported / original)) over rules the original actually followed.
 */
export function compareFidelity(rules: Rule[], original: string[], ported: string[]): { perRule: RuleFidelity[]; score: number } {
  const a = ruleShares(rules, original);
  const b = ruleShares(rules, ported);
  const perRule = measured(rules).map((r) => ({ id: r.id, ears: r.ears, original: a[r.id], ported: b[r.id] }));
  const counted = perRule.filter((r) => r.original > 0);
  const score = counted.length ? (100 * counted.reduce((s, r) => s + Math.min(1, r.ported / r.original), 0)) / counted.length : 0;
  return { perRule, score: Math.round(score * 10) / 10 };
}

/** Requirement 3.1: rules more than 10 points below the original. */
export function fallingShort(perRule: RuleFidelity[], margin = SHORT_MARGIN): RuleFidelity[] {
  return perRule.filter((r) => r.ported < r.original - margin);
}

/** Requirement 3.2: stress the rules that fell short and show up to 3 real replies as examples of the voice. */
export function tunedPrompt(p: Persona, short: RuleFidelity[], examples: string[]): string {
  const base = toSystemPrompt(p);
  if (!short.length) return base;
  const stress = short.map((r) => `- ${r.ears}`).join('\n');
  const ex = examples
    .filter((e) => e.trim())
    .slice(0, MAX_EXAMPLES)
    .map((e, i) => `Example ${i + 1}:\n${e.trim()}`)
    .join('\n\n');
  return `${base}\n\nMost important, you broke these before, follow them on every reply:\n${stress}${ex ? `\n\nReal replies in this voice (match their length, tone and shape, not their content):\n${ex}` : ''}`;
}
