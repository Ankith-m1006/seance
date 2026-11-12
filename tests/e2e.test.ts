import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseFile } from '../src/core/parse';
import { cleanAndSummarise } from '../src/core/pipeline';
import { listModels, selectModel } from '../src/core/select';

describe('whole pipeline on the synthetic ChatGPT export (task 9)', () => {
  it('parses, picks the main model, scrubs contact details and summarises', () => {
    const text = readFileSync('fixtures/chatgpt-export.sample.json', 'utf8');
    const { format, conversations } = parseFile(text, 'conversations.json');
    expect(format).toBe('chatgpt');
    expect(conversations).toHaveLength(12);
    const [top] = listModels(conversations);
    expect(top.model).toBe('gpt-4o');
    const { exchanges, summary } = cleanAndSummarise(conversations, selectModel(conversations, top.model), ['Ravi']);
    const all = JSON.stringify(exchanges);
    expect(all).not.toContain('ravi.k@example.org');
    expect(all).not.toContain('98450 12345');
    expect(summary.replies).toBe(exchanges.length);
    expect(summary.sample.length).toBeLessThanOrEqual(5);
  });
});
