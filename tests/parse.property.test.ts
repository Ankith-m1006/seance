import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { detectFormat, parseChatGPT, parseCsv, parseFile, parseJsonArray } from '../src/core/parse';
import { listModels, selectModel } from '../src/core/select';
import { UNKNOWN_MODEL, type Conversation, type Message } from '../src/core/types';

const text = fc.string({ minLength: 1, maxLength: 60 }).filter((s) => s.trim().length > 0 && s === s.trim());
const message: fc.Arbitrary<Message> = fc
  .tuple(fc.constantFrom('user', 'assistant'), text, fc.constantFrom('gpt-4o', 'gpt-4', undefined))
  .map(([role, content, model]) => ({ role: role as Message['role'], content, ...(role === 'assistant' && model ? { model } : {}) }));
const conversation = fc.tuple(fc.uuid(), fc.array(message, { minLength: 1, maxLength: 8 })).map(([id, messages]) => ({ id, messages }) as Conversation);
const conversations = fc.array(conversation, { minLength: 1, maxLength: 5 });

/** Writes conversations in ChatGPT's export shape (a linked mapping tree), so parsing can be checked as a round trip. */
function toChatGPT(convs: Conversation[]) {
  return convs.map((c) => {
    const mapping: Record<string, unknown> = { root: { id: 'root', message: null, parent: null, children: c.messages.length ? ['n0'] : [] } };
    c.messages.forEach((m, i) => {
      mapping[`n${i}`] = {
        id: `n${i}`,
        parent: i === 0 ? 'root' : `n${i - 1}`,
        children: i < c.messages.length - 1 ? [`n${i + 1}`] : [],
        message: { author: { role: m.role }, content: { parts: [m.content] }, metadata: m.model ? { model_slug: m.model } : {} },
      };
    });
    return { id: c.id, title: 'chat', mapping, current_node: c.messages.length ? `n${c.messages.length - 1}` : 'root' };
  });
}

const csvEscape = (s: string) => `"${s.replace(/"/g, '""')}"`;
function toCsv(convs: Conversation[]) {
  const rows = ['conversation_id,role,content,model'];
  for (const c of convs) for (const m of c.messages) rows.push([c.id, m.role, csvEscape(m.content), m.model ?? ''].join(','));
  return rows.join('\n');
}

describe('parsing (Requirement 1)', () => {
  it('1.1 + 1.6: ChatGPT export round trip keeps every message in order', () => {
    fc.assert(fc.property(conversations, (convs) => {
      expect(parseChatGPT(toChatGPT(convs)).map((c) => c.messages)).toEqual(convs.map((c) => c.messages));
    }));
  });

  it('1.2: JSON array round trip', () => {
    fc.assert(fc.property(conversations, (convs) => {
      expect(parseJsonArray(JSON.parse(JSON.stringify(convs)))).toEqual(convs);
    }));
  });

  it('1.3 + 1.6: CSV round trip, including commas, quotes and newlines inside messages', () => {
    fc.assert(fc.property(conversations.filter((cs) => new Set(cs.map((c) => c.id)).size === cs.length), (convs) => {
      expect(parseCsv(toCsv(convs)).map((c) => c.messages)).toEqual(convs.map((c) => c.messages));
    }));
  });

  it('detects each format and rejects unknown files (1.4)', () => {
    fc.assert(
      fc.property(conversations, (convs) => {
        expect(detectFormat(JSON.stringify(toChatGPT(convs)))).toBe('chatgpt');
        expect(detectFormat(JSON.stringify(convs))).toBe('json-array');
        expect(detectFormat(toCsv(convs))).toBe('csv');
      }),
    );
    expect(() => parseFile('hello world', 'notes.txt')).toThrow(/not a format/);
  });
});

describe('model selection (Requirement 2)', () => {
  it('2.1 + 2.3: reply counts per model add up to all assistant replies', () => {
    fc.assert(
      fc.property(conversations, (convs) => {
        const total = convs.flatMap((c) => c.messages).filter((m) => m.role === 'assistant').length;
        expect(listModels(convs).reduce((s, m) => s + m.replies, 0)).toBe(total);
      }),
    );
  });

  it('2.2 + 2.4: keeps only the chosen model, each reply with the user message just before it', () => {
    fc.assert(
      fc.property(conversations, fc.constantFrom('gpt-4o', 'gpt-4', UNKNOWN_MODEL), (convs, model) => {
        const ex = selectModel(convs, model);
        const expected: string[] = [];
        for (const c of convs) {
          let ctx = '';
          for (const m of c.messages) {
            if (m.role === 'user') ctx = m.content;
            else if ((m.model ?? UNKNOWN_MODEL) === model) expected.push(`${ctx}\u0000${m.content}`);
          }
        }
        expect(ex.map((e) => `${e.context}\u0000${e.reply}`)).toEqual(expected);
      }),
    );
  });
});
