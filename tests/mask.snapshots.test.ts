// Spec notice-feeds, task 9.1: dated snapshot IDs (`<model>-YYYY-MM-DD`) match the watched model.
// Validates: Requirements 2.12, 2.11
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { filterLines, htmlToLines } from '../src/core/feeds';
import { findDeprecations } from '../src/core/mask';

const fixture = readFileSync(resolve(__dirname, '../fixtures/feeds/openai-multiline.sample.html'), 'utf8');

describe('snapshot suffix matches the watched model', () => {
  it('gpt-4o-mini-2024-07-18 matches gpt-4o-mini, date is not the ID date', () => {
    const r = findDeprecations('GPT-4o mini (gpt-4o-mini-2024-07-18) Deprecated', ['gpt-4o-mini']);
    expect(r).toHaveLength(1);
    expect(r[0].date).toBeUndefined();
  });

  it('gpt-4.1-mini-2025-04-14 matches gpt-4.1-mini; standalone date is returned instead of the ID date', () => {
    const r = findDeprecations('gpt-4.1-mini-2025-04-14 is deprecated, retires Jun 30, 2027', ['gpt-4.1-mini']);
    expect(r).toHaveLength(1);
    expect(r[0].date).toBe('June 30, 2027');
  });
});

describe('the "-" guard otherwise stays', () => {
  it('gpt-4o does not match gpt-4o-mini, gpt-4o-mini-2024-07-18 or gpt-4o-audio', () => {
    for (const t of ['gpt-4o-mini is deprecated', 'gpt-4o-mini-2024-07-18 is deprecated', 'gpt-4o-audio is deprecated']) {
      expect(findDeprecations(t, ['gpt-4o'])).toHaveLength(0);
    }
  });
});

const seg = fc.stringMatching(/^[a-z][a-z0-9]{0,5}$/);
const arbModel = fc.array(seg, { minLength: 2, maxLength: 4 }).map((s) => s.join('-'));
const arbDate = fc
  .tuple(fc.integer({ min: 2000, max: 2099 }), fc.integer({ min: 1, max: 12 }), fc.integer({ min: 1, max: 28 }))
  .map(([y, m, d]) => `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`);

describe('property: <model>-<date>', () => {
  it('matches <model>, never a strict "-" prefix of it, and the date is never returned', () => {
    fc.assert(
      fc.property(arbModel, arbDate, (model, date) => {
        const line = `${model}-${date} is deprecated`;
        const hit = findDeprecations(line, [model]);
        expect(hit).toHaveLength(1);
        expect(hit[0].date).toBeUndefined();
        const parts = model.split('-');
        for (let i = 1; i < parts.length; i++) {
          expect(findDeprecations(line, [parts.slice(0, i).join('-')])).toHaveLength(0);
        }
      }),
      { numRuns: 100 },
    );
  });
});

describe('multiline fixture keeps the dated gpt-4o-mini row', () => {
  const lines = htmlToLines(fixture);
  it('gpt-4o-mini watched: the snapshot row is kept', () => {
    const kept = filterLines(lines, ['gpt-4o-mini']);
    expect(kept.some((l) => l.includes('gpt-4o-mini-2024-07-18') && l.includes('Deprecated'))).toBe(true);
  });
  it('gpt-4o watched: the snapshot row is not kept', () => {
    const kept = filterLines(lines, ['gpt-4o']);
    expect(kept.some((l) => l.includes('gpt-4o-mini'))).toBe(false);
    expect(kept).toHaveLength(1);
  });
});
