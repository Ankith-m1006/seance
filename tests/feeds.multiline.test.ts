// Spec notice-feeds, task 7.1: a table row split across source lines must still come out as one line.
// Validates: Requirements 2.3
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { filterLines, htmlToLines } from '../src/core/feeds';

const fixture = readFileSync(resolve(__dirname, '../fixtures/feeds/openai-multiline.sample.html'), 'utf8');

describe('htmlToLines on a multiline table', () => {
  it('keeps the gpt-4o row as one line with the model and "Deprecated"', () => {
    const kept = filterLines(htmlToLines(fixture), ['gpt-4o']);
    expect(kept).toHaveLength(1);
    expect(kept[0]).toContain('gpt-4o-2024-08-06');
    expect(kept[0]).toContain('Deprecated');
  });
});
