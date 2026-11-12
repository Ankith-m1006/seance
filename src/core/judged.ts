// Spec persona-extraction, task 6: situational rules written by a language model from scrubbed exchanges.
import type { Rule } from './persona';
import type { Exchange } from './types';

export const MAX_EXCHANGES = 40;
export const MAX_CHARS = 600;

/** Only scrubbed text goes out (Requirement 2.4): callers pass exchanges after cleanAndSummarise. */
export function buildJudgeRequest(model: string, exchanges: Exchange[]) {
  return {
    model,
    exchanges: exchanges.slice(0, MAX_EXCHANGES).map((e) => ({ user: e.context.slice(0, MAX_CHARS), reply: e.reply.slice(0, MAX_CHARS) })),
  };
}

/** Keeps only well-formed EARS rules from the model's answer and marks them as judged. */
export function toJudgedRules(raw: unknown): Rule[] {
  const list = (raw as { rules?: { when?: unknown; shall?: unknown }[] })?.rules;
  if (!Array.isArray(list)) return [];
  return list
    .filter((r) => typeof r?.when === 'string' && typeof r?.shall === 'string' && r.when.trim() && r.shall.trim())
    .slice(0, 8)
    .map((r, i) => {
      const when = String(r.when).trim().replace(/^when\s+/i, '').replace(/[.\s]+$/, '').slice(0, 140);
      const shall = String(r.shall).trim().replace(/^(the assistant\s+)?shall\s+/i, '').replace(/[.\s]+$/, '').slice(0, 160);
      return { id: `judged-${i + 1}`, ears: `WHEN ${when}, THE assistant SHALL ${shall}.`, observed: 0, kind: 'judged' as const };
    });
}
