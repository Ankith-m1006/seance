// Spec persona-extraction: measure the voice, write it as EARS rules with machine checks, export it.

export interface Fingerprint {
  replies: number;
  medianWords: number;
  p90Words: number;
  questionEnding: number; // share 0..1
  listUse: number;
  headingUse: number;
  emojiPerReply: number;
  exclamationsPerReply: number;
  openers: { text: string; share: number }[];
}

export type CheckType = 'maxWords' | 'minWords' | 'endsWithQuestion' | 'noList' | 'usesList' | 'noHeadings' | 'noEmoji' | 'maxExclamations' | 'startsWithOneOf';
export interface Check {
  type: CheckType;
  n?: number;
  words?: string[];
}
export interface Rule {
  id: string;
  ears: string;
  check?: Check;
  observed: number; // share of the original replies that pass (measured rules)
  kind: 'measured' | 'judged';
}
export interface Persona {
  model: string;
  fingerprint: Fingerprint;
  rules: Rule[];
}

export const KEEP_RULE_AT = 0.7;

// ---------- text helpers (pure) ----------

export const words = (t: string) => t.trim().split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w));
export const wordCount = (t: string) => words(t).length;
const lines = (t: string) => t.split(/\r?\n/);
export const hasList = (t: string) => lines(t).some((l) => /^\s*(?:[-*•]|\d+[.)])\s+\S/.test(l));
export const hasHeading = (t: string) => lines(t).some((l) => /^\s*#{1,6}\s+\S/.test(l) || /^\s*\*\*[^*]+\*\*\s*$/.test(l));
export const emojiCount = (t: string) => (t.match(/\p{Extended_Pictographic}/gu) ?? []).length;
export const exclamations = (t: string) => (t.match(/!/g) ?? []).length;
export const endsWithQuestion = (t: string) => /\?["')\]\s]*$/.test(t.trim());
/** First two words, lower-cased, without punctuation: "Honestly?" -> "honestly". */
export const opener = (t: string) =>
  words(t)
    .slice(0, 2)
    .map((w) => w.toLowerCase().replace(/[^\p{L}\p{N}']/gu, ''))
    .filter(Boolean)
    .join(' ');
const firstWord = (t: string) => opener(t).split(' ')[0] ?? '';

function quantile(sorted: number[], q: number): number {
  if (!sorted.length) return 0;
  const i = Math.min(sorted.length - 1, Math.max(0, Math.ceil(q * sorted.length) - 1));
  return sorted[i];
}
const share = (xs: string[], f: (x: string) => boolean) => (xs.length ? xs.filter(f).length / xs.length : 0);
const round3 = (x: number) => Math.round(x * 1000) / 1000;

// ---------- Requirement 1 ----------

export function fingerprint(replies: string[]): Fingerprint {
  const n = replies.length;
  const lens = replies.map(wordCount).sort((a, b) => a - b);
  const counts = new Map<string, number>();
  for (const r of replies) {
    const w = firstWord(r);
    if (w) counts.set(w, (counts.get(w) ?? 0) + 1);
  }
  const openers = [...counts.entries()]
    .map(([text, c]) => ({ text, share: round3(c / Math.max(1, n)) }))
    .sort((a, b) => b.share - a.share || a.text.localeCompare(b.text))
    .slice(0, 5);
  return {
    replies: n,
    medianWords: quantile(lens, 0.5),
    p90Words: quantile(lens, 0.9),
    questionEnding: round3(share(replies, endsWithQuestion)),
    listUse: round3(share(replies, hasList)),
    headingUse: round3(share(replies, hasHeading)),
    emojiPerReply: round3(n ? replies.reduce((s, r) => s + emojiCount(r), 0) / n : 0),
    exclamationsPerReply: round3(n ? replies.reduce((s, r) => s + exclamations(r), 0) / n : 0),
    openers,
  };
}

// ---------- Requirement 3: checks ----------

export const CHECKS: Record<CheckType, (reply: string, c: Check) => boolean> = {
  maxWords: (r, c) => wordCount(r) <= (c.n ?? Infinity),
  minWords: (r, c) => wordCount(r) >= (c.n ?? 0),
  endsWithQuestion: (r) => endsWithQuestion(r),
  noList: (r) => !hasList(r),
  usesList: (r) => hasList(r),
  noHeadings: (r) => !hasHeading(r),
  noEmoji: (r) => emojiCount(r) === 0,
  maxExclamations: (r, c) => exclamations(r) <= (c.n ?? 0),
  startsWithOneOf: (r, c) => (c.words ?? []).includes(firstWord(r)),
};

export function runCheck(check: Check, reply: string): boolean {
  return CHECKS[check.type](reply, check);
}

export function checkReply(rules: Rule[], reply: string): { ruleId: string; pass: boolean }[] {
  return rules.filter((r) => r.check).map((r) => ({ ruleId: r.id, pass: runCheck(r.check!, reply) }));
}

// ---------- Requirement 2 ----------

export function deriveRules(fp: Fingerprint, replies: string[]): Rule[] {
  if (!replies.length) return [];
  const candidates: Omit<Rule, 'observed' | 'kind'>[] = [
    { id: 'length', ears: `THE assistant SHALL keep replies under ${fp.p90Words} words.`, check: { type: 'maxWords', n: fp.p90Words } },
    fp.questionEnding >= 0.5 && { id: 'question', ears: 'THE assistant SHALL end its reply with a question that invites the user to continue.', check: { type: 'endsWithQuestion' } },
    fp.listUse <= 0.3 && { id: 'no-list', ears: 'THE assistant SHALL answer in flowing sentences and SHALL NOT use bullet or numbered lists.', check: { type: 'noList' } },
    fp.listUse >= 0.7 && { id: 'list', ears: 'THE assistant SHALL structure its answer as a list.', check: { type: 'usesList' } },
    fp.headingUse <= 0.3 && { id: 'no-heading', ears: 'THE assistant SHALL NOT use headings.', check: { type: 'noHeadings' } },
    fp.emojiPerReply < 0.3 && { id: 'no-emoji', ears: 'THE assistant SHALL NOT use emoji.', check: { type: 'noEmoji' } },
    { id: 'exclaim', ears: `THE assistant SHALL use at most ${Math.max(1, Math.round(fp.exclamationsPerReply))} exclamation mark(s) per reply.`, check: { type: 'maxExclamations', n: Math.max(1, Math.round(fp.exclamationsPerReply)) } },
    fp.openers.length > 0 && fp.openers.slice(0, 3).reduce((s, o) => s + o.share, 0) >= 0.5 && {
      id: 'opener',
      ears: `THE assistant SHALL usually open with one of: ${fp.openers.slice(0, 3).map((o) => `"${o.text}"`).join(', ')}.`,
      check: { type: 'startsWithOneOf', words: fp.openers.slice(0, 3).map((o) => o.text) },
    },
  ].filter(Boolean) as Omit<Rule, 'observed' | 'kind'>[];
  return candidates
    .map((c) => ({ ...c, kind: 'measured' as const, observed: round3(share(replies, (r) => runCheck(c.check!, r))) }))
    .filter((r) => r.observed >= KEEP_RULE_AT);
}

export function extractPersona(model: string, replies: string[]): Persona {
  const fp = fingerprint(replies);
  return { model, fingerprint: fp, rules: deriveRules(fp, replies) };
}

// ---------- Requirement 4 ----------

export function toSteering(p: Persona): string {
  const rules = p.rules.map((r) => `- ${r.ears}${r.kind === 'measured' ? ` _(${Math.round(r.observed * 100)}% of ${p.fingerprint.replies} original replies)_` : ' _(judged)_'}`).join('\n');
  return `---\ninclusion: always\n---\n# Voice of ${p.model} (recovered by Séance)\n\nWrite every reply in the voice below. These rules were measured from ${p.fingerprint.replies} real replies of ${p.model}.\n\n${rules}\n`;
}

export function toSystemPrompt(p: Persona): string {
  return `You are an assistant that writes in the voice of ${p.model}. Follow every rule:\n${p.rules.map((r, i) => `${i + 1}. ${r.ears.replace(/^THE assistant SHALL /, 'Always ').replace(/SHALL NOT/g, 'never')}`).join('\n')}`;
}
