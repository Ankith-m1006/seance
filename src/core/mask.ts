// Spec death-mask-and-drift: capture how a model answers while it is alive, and notice when it changes.
import { ruleShares } from './fidelity';
import type { Rule } from './persona';
import { mulberry32, styleMatch } from './proof';

export const PROBES = 12;
export const STABLE_MARGIN = 5;
export const DRIFT_FLOOR = 20;

export interface Mask {
  version: 1;
  model: string;
  capturedAt: string;
  system: string;
  probes: string[];
  replies: string[]; // first replay, aligned with probes ('' where it failed)
  ruleShares: Record<string, number>;
  rules: Rule[]; // the measured rules, so a mask can be re-checked on its own (CLI, hooks)
  noise: number; // drift between the two capture replays
  wordingBaseline?: number; // mean word overlap between the two capture replays (how alike the model is to itself)
}

export type Verdict = 'stable' | 'watch' | 'drifted' | 'unchecked';

export interface DriftReport {
  drift: number;
  styleDrift: number;
  ruleDrift: number;
  wordingDrift: number;
  noise: number;
  answered: number; // share of probes that got a reply
  verdict: Verdict;
  changed: { id: string; ears: string; before: number; after: number }[];
}

const round1 = (x: number) => Math.round(x * 10) / 10;
const measured = (rules: Rule[]) => rules.filter((r) => r.kind === 'measured' && r.check);

/** Requirement 1: up to n unique probes, chosen by a seeded shuffle so every later check asks the same things. */
export function pickProbes(messages: string[], n = PROBES, seed = 1): string[] {
  const unique = [...new Set(messages.map((m) => m.trim()).filter(Boolean))];
  const rand = mulberry32(seed);
  for (let i = unique.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [unique[i], unique[j]] = [unique[j], unique[i]];
  }
  return unique.slice(0, n);
}

/**
 * Requirement 3.2: mean of style drift (100 - style match) and rule drift (100 * mean |share change| over the rules
 * either side followed). Symmetric: gaining a rule is as much a change as losing it.
 */
export function driftScore(before: string[], after: string[], rules: Rule[]): { drift: number; styleDrift: number; ruleDrift: number } {
  const styleDrift = round1(100 - styleMatch(before, after));
  const a = ruleShares(rules, before);
  const b = ruleShares(rules, after);
  const ids = measured(rules)
    .map((r) => r.id)
    .filter((id) => a[id] > 0 || b[id] > 0);
  const ruleDrift = ids.length ? round1((100 * ids.reduce((s, id) => s + Math.abs(a[id] - b[id]), 0)) / ids.length) : 0;
  const drift = round1(Math.min(100, Math.max(0, (styleDrift + ruleDrift) / 2)));
  return { drift, styleDrift, ruleDrift };
}

/** Requirement 3.4 and 3.6: judged against the model's own measured noise, and never "stable" without answers. */
export function verdict(drift: number, noise: number, answered: number): Verdict {
  if (answered < 0.5) return 'unchecked';
  if (drift <= noise + STABLE_MARGIN) return 'stable';
  if (drift > Math.max(DRIFT_FLOOR, 2 * noise)) return 'drifted';
  return 'watch';
}

/** Share of distinct words two replies have in common (Jaccard): 1 for the same text, symmetric, 0..1. */
export function wordOverlap(a: string, b: string): number {
  const A = new Set(a.toLowerCase().match(/[\p{L}\p{N}']+/gu) ?? []);
  const B = new Set(b.toLowerCase().match(/[\p{L}\p{N}']+/gu) ?? []);
  if (!A.size && !B.size) return 1;
  let shared = 0;
  for (const w of A) if (B.has(w)) shared++;
  return shared / (A.size + B.size - shared);
}

const meanOverlap = (a: string[], b: string[]) => (a.length ? a.reduce((s, x, i) => s + wordOverlap(x, b[i]), 0) / a.length : 1);

const answeredShare = (replies: (string | null | undefined)[]) => (replies.length ? replies.filter((r) => r && r.trim()).length / replies.length : 0);

/** Requirement 2.2-2.3: a mask from two replays of the same probes, or the reason it cannot be saved. */
export function buildMask(
  model: string,
  system: string,
  probes: string[],
  first: (string | null)[],
  second: (string | null)[],
  rules: Rule[],
  capturedAt = new Date().toISOString(),
): Mask | { error: string } {
  const a1 = answeredShare(first);
  const a2 = answeredShare(second);
  if (a1 < 0.5 || a2 < 0.5)
    return { error: `Only ${Math.round(Math.min(a1, a2) * 100)}% of the probes got a reply, so this would not be a faithful mask. Try again.` };
  const r1 = first.map((x) => x ?? '');
  const both = probes.map((_, i) => i).filter((i) => first[i] && second[i]);
  const p1 = both.map((i) => first[i]!);
  const p2 = both.map((i) => second[i]!);
  const noise = driftScore(p1, p2, rules).drift;
  const wordingBaseline = Math.round(meanOverlap(p1, p2) * 1000) / 1000;
  return { version: 1, model, capturedAt, system, probes, replies: r1, ruleShares: ruleShares(rules, r1.filter(Boolean)), rules: measured(rules), noise, wordingBaseline };
}

/** Requirement 3: replay result against the mask, with the rules that moved most first. */
export function driftReport(mask: Mask, replies: (string | null)[], rules: Rule[] = mask.rules ?? []): DriftReport {
  // a probe only counts when both the mask and this run have a reply to compare (an empty mask proves nothing)
  const both = mask.probes.map((_, i) => i).filter((i) => mask.replies[i] && replies[i]);
  const answered = mask.probes.length ? both.length / mask.probes.length : 0;
  const before = both.map((i) => mask.replies[i]);
  const after = both.map((i) => replies[i]!);
  const base = both.length ? driftScore(before, after, rules) : { drift: 0, styleDrift: 0, ruleDrift: 0 };
  const { styleDrift, ruleDrift } = base;
  // Wording: a model can keep every rule and the overall style yet phrase things differently (a real model swap did
  // exactly that). Measured against how much the model's own two capture replays shared, so its normal rewording is 0.
  const ref = mask.wordingBaseline;
  const wordingDrift =
    ref && both.length ? round1(Math.min(100, Math.max(0, (100 * (ref - meanOverlap(before, after))) / ref))) : 0;
  const drift = ref ? round1(Math.min(100, (styleDrift + ruleDrift + wordingDrift) / 3)) : base.drift;
  const a = ruleShares(rules, before);
  const b = ruleShares(rules, after);
  const changed = measured(rules)
    .map((r) => ({ id: r.id, ears: r.ears, before: a[r.id], after: b[r.id] }))
    .filter((c) => c.before !== c.after)
    .sort((x, y) => Math.abs(y.after - y.before) - Math.abs(x.after - x.before));
  return { drift, styleDrift, ruleDrift, wordingDrift, noise: mask.noise, answered, verdict: verdict(drift, mask.noise, answered), changed };
}

// ---------- Requirement 4: deprecation notices ----------

const RETIRE = /deprecat|retir|sunset|shut\s*down|end[\s-]of[\s-]life/i;
const ISO = /(?<![\w-])(\d{4}-\d{2}-\d{2})(?![\w-])/;
const LONG = /\b((?:January|February|March|April|May|June|July|August|September|October|November|December)\s+\d{1,2},\s+\d{4})\b/;
const SHORT = /\b(Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sept?|Oct|Nov|Dec)\.?\s+(\d{1,2}),\s+(\d{4})\b/i;
const MONTHS: Record<string, string> = {
  jan: 'January', feb: 'February', mar: 'March', apr: 'April', jun: 'June', jul: 'July',
  aug: 'August', sep: 'September', sept: 'September', oct: 'October', nov: 'November', dec: 'December',
};
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// The model to move TO comes after one of these; only the part of the line before it is about the retiring model.
const REPLACEMENT = /\b(?:move|moving|migrate|migrating|switch|switching|upgrade|upgrading)\s+to\b|\breplac(?:ed|ing)?\s+(?:by|with)\b|\bin\s+favou?r\s+of\b|\binstead\b/i;

export interface Deprecation {
  model: string;
  date?: string;
  line: string;
}

/** Lines that name a watched model together with a retirement word; "gpt-4o" never matches inside "gpt-4o-mini". */
export function findDeprecations(text: string, models: string[]): Deprecation[] {
  const out: Deprecation[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    const cut = line.search(REPLACEMENT);
    const subject = cut >= 0 ? line.slice(0, cut) : line;
    if (!line || !RETIRE.test(subject)) continue;
    for (const model of models) {
      const re = new RegExp(`(?<![\\w.-])${escape(model)}(?:-\\d{4}-\\d{2}-\\d{2})?(?![\\w-]|\\.\\w)(?!\\s+(?:mini|nano|pro|turbo|max|lite|plus)\\b)`, 'i');
      if (!re.test(subject)) continue;
      const short = line.match(SHORT);
      const date = line.match(ISO)?.[1] ?? line.match(LONG)?.[1] ?? (short ? `${MONTHS[short[1].toLowerCase()]} ${Number(short[2])}, ${short[3]}` : undefined);
      out.push(date ? { model, date, line } : { model, line });
    }
  }
  return out;
}
