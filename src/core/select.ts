import { UNKNOWN_MODEL, type Conversation, type Exchange } from './types';

const modelOf = (m: { model?: string }) => m.model?.trim() || UNKNOWN_MODEL;

/** Requirement 2.1, 2.3: every model that wrote assistant replies, with its reply count, most replies first. */
export function listModels(conversations: Conversation[]): { model: string; replies: number }[] {
  const counts = new Map<string, number>();
  for (const c of conversations) for (const m of c.messages) if (m.role === 'assistant') counts.set(modelOf(m), (counts.get(modelOf(m)) ?? 0) + 1);
  return [...counts.entries()].map(([model, replies]) => ({ model, replies })).sort((a, b) => b.replies - a.replies || a.model.localeCompare(b.model));
}

/** Requirement 2.2, 2.4: only the chosen model's replies, each with the user message before it as context. */
export function selectModel(conversations: Conversation[], model: string): Exchange[] {
  const out: Exchange[] = [];
  for (const c of conversations) {
    let context = '';
    for (const m of c.messages) {
      if (m.role === 'user') context = m.content;
      else if (m.role === 'assistant' && modelOf(m) === model) out.push({ conversationId: c.id, context, reply: m.content });
    }
  }
  return out;
}
