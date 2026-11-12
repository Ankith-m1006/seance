import { addCounts, emptyCounts, scrub } from './scrub';
import type { Conversation, Exchange, PiiCounts } from './types';

export const WEAK_PERSONA_BELOW = 20;

export interface Summary {
  conversations: number;
  replies: number;
  scrubbed: PiiCounts;
  weak: boolean;
  sample: Exchange[];
}

/** Requirement 3 + 4: scrub every kept exchange (context and reply) and summarise the corpus. */
export function cleanAndSummarise(conversations: Conversation[], exchanges: Exchange[], names: string[] = []): { exchanges: Exchange[]; summary: Summary } {
  let total = emptyCounts();
  const cleaned = exchanges.map((e) => {
    const c = scrub(e.context, names);
    const r = scrub(e.reply, names);
    total = addCounts(total, addCounts(c.counts, r.counts));
    return { ...e, context: c.text, reply: r.text };
  });
  const used = new Set(cleaned.map((e) => e.conversationId));
  return {
    exchanges: cleaned,
    summary: {
      conversations: conversations.filter((c) => used.has(c.id)).length,
      replies: cleaned.length,
      scrubbed: total,
      weak: cleaned.length < WEAK_PERSONA_BELOW,
      sample: cleaned.slice(0, 5),
    },
  };
}
