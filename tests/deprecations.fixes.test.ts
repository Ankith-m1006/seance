// Spec notice-feeds, task 8.1: findDeprecations fixes (bugfix.md 2.10 and 2.11; design "Follow-up: findDeprecations fixes").
// Written before the fix: these are expected to FAIL on the current mask.ts.
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { findDeprecations } from '../src/core/mask';

const VARIANTS = ['mini', 'nano', 'pro', 'turbo', 'max', 'lite', 'plus'];
const mixCase = (s: string, mask: boolean[]) => [...s].map((c, i) => (mask[i % mask.length] ? c.toUpperCase() : c.toLowerCase())).join('');

const FULL = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const SHORT: [string, string][] = [
  ['Jan', 'January'], ['Feb', 'February'], ['Mar', 'March'], ['Apr', 'April'], ['Jun', 'June'], ['Jul', 'July'],
  ['Aug', 'August'], ['Sep', 'September'], ['Sept', 'September'], ['Oct', 'October'], ['Nov', 'November'], ['Dec', 'December'],
];

describe('findDeprecations: variant words (bugfix 2.10)', () => {
  it('"GPT-4o mini" is not a match for gpt-4o', () => {
    expect(findDeprecations('GPT-4o mini will be deprecated on 2027-02-14.', ['gpt-4o'])).toEqual([]);
  });

  it('gpt-4o-mini and "gpt-4o mini" still match when the variant is itself watched', () => {
    expect(findDeprecations('gpt-4o-mini will be deprecated.', ['gpt-4o-mini']).map((d) => d.model)).toEqual(['gpt-4o-mini']);
    expect(findDeprecations('GPT-4o mini will be deprecated.', ['gpt-4o mini']).map((d) => d.model)).toEqual(['gpt-4o mini']);
  });

  it('property: base model followed by any variant word (any case) never matches; the variant model does', () => {
    fc.assert(
      fc.property(
        fc.constantFrom(...VARIANTS),
        fc.array(fc.boolean(), { minLength: 1, maxLength: 8 }),
        fc.constantFrom('gpt-4o', 'gpt-4.1', 'claude-3'),
        fc.constantFrom(' ', '  ', '\t'),
        (variant, mask, base, gap) => {
          const v = mixCase(variant, mask);
          const line = `${mixCase(base, mask)}${gap}${v} is deprecated.`;
          expect(findDeprecations(line, [base])).toEqual([]);
          expect(findDeprecations(line, [`${base}${gap}${variant}`]).length).toBe(1);
          const dashed = `${base}-${v} is deprecated.`;
          expect(findDeprecations(dashed, [`${base}-${variant}`]).length).toBe(1);
        },
      ),
    );
  });
});

describe('findDeprecations: date picking (bugfix 2.11)', () => {
  it('ignores an ISO date embedded in a model ID', () => {
    const [d] = findDeprecations('gpt-4o-2024-08-06 is deprecated.', ['gpt-4o-2024-08-06']);
    expect(d).toBeDefined();
    expect(d.date).toBeUndefined();
  });

  it('prefers a standalone date over an ID-embedded one', () => {
    const [d] = findDeprecations('gpt-4o-2024-08-06 is deprecated on 2027-03-01.', ['gpt-4o-2024-08-06']);
    expect(d.date).toBe('2027-03-01');
  });

  it('parses short-month dates and returns the full-month form', () => {
    expect(findDeprecations('gpt-4o will be retired Jan 14, 2027.', ['gpt-4o'])[0].date).toBe('January 14, 2027');
    expect(findDeprecations('gpt-4o will be retired Sept 3, 2026.', ['gpt-4o'])[0].date).toBe('September 3, 2026');
    expect(findDeprecations('gpt-4o will be retired Sep. 3, 2026.', ['gpt-4o'])[0].date).toBe('September 3, 2026');
  });

  it('keeps full-month and standalone ISO output unchanged', () => {
    expect(findDeprecations('gpt-4o retires February 3, 2027.', ['gpt-4o'])[0].date).toBe('February 3, 2027');
    expect(findDeprecations('gpt-4o retires 2027-02-14.', ['gpt-4o'])[0].date).toBe('2027-02-14');
  });

  it('property: short-month dates (with or without a period) come back in full-month form', () => {
    fc.assert(
      fc.property(
        fc.constantFrom(...SHORT),
        fc.boolean(),
        fc.integer({ min: 1, max: 28 }),
        fc.integer({ min: 2025, max: 2035 }),
        ([abbr, full], dot, day, year) => {
          const line = `gpt-4o will be retired ${abbr}${dot ? '.' : ''} ${day}, ${year}.`;
          expect(findDeprecations(line, ['gpt-4o'])[0]?.date).toBe(`${full} ${day}, ${year}`);
        },
      ),
    );
  });

  it('property: an ID-embedded ISO date is never returned as the date', () => {
    fc.assert(
      fc.property(
        fc.date({ min: new Date('2020-01-01'), max: new Date('2035-12-28') }),
        fc.constantFrom('gpt-4o', 'gpt-4.1', 'claude-3'),
        (when, base) => {
          const iso = when.toISOString().slice(0, 10);
          const id = `${base}-${iso}`;
          const line = `${id} is deprecated.`;
          const found = findDeprecations(line, [id]);
          expect(found.length).toBe(1);
          expect(found[0].date).toBeUndefined();
          // a full-month date on the same line is chosen instead
          const withDate = findDeprecations(`${line} Shutdown ${FULL[when.getUTCMonth()]} 5, 2030.`, [id]);
          expect(withDate[0].date).toBe(`${FULL[when.getUTCMonth()]} 5, 2030`);
        },
      ),
    );
  });
});
