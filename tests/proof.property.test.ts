import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { chanceAtLeast, makeBlindPairs, scoreGuesses, styleMatch } from '../src/core/proof';

const texts = fc.array(fc.string({ maxLength: 120 }), { minLength: 1, maxLength: 30 });

describe('blind pairs (Requirement 1)', () => {
  it('1.2: the same seed gives the same test, and the original is first in half of the pairs', () => {
    fc.assert(
      fc.property(texts, fc.integer(), (msgs, seed) => {
        const orig = msgs.map((m) => `orig ${m}`);
        const rev = msgs.map((m) => `rev ${m}`);
        const p1 = makeBlindPairs(msgs, orig, rev, seed);
        expect(makeBlindPairs(msgs, orig, rev, seed)).toEqual(p1);
        const firsts = p1.filter((p) => p.original === 'a').length;
        expect(firsts === Math.floor(msgs.length / 2) || firsts === Math.ceil(msgs.length / 2)).toBe(true);
        for (const p of p1) expect(p[p.original].startsWith('orig ')).toBe(true);
      }),
    );
  });
});

describe('chance (Requirements 1.3, 1.4, 2.2)', () => {
  it('is 1 for zero correct, within 0..1, and never rises as the score rises', () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 60 }), (n) => {
        expect(chanceAtLeast(0, n)).toBe(1);
        let prev = 1;
        for (let k = 0; k <= n; k++) {
          const p = chanceAtLeast(k, n);
          expect(p >= 0 && p <= 1).toBe(true);
          expect(p).toBeLessThanOrEqual(prev + 1e-12);
          prev = p;
        }
      }),
    );
  });

  it('perfect guessing on 10 pairs is clearly better than chance; 5 of 10 is not', () => {
    const pairs = makeBlindPairs(Array(10).fill('m'), Array(10).fill('o'), Array(10).fill('r'), 7);
    expect(scoreGuesses(pairs, pairs.map((p) => p.original)).indistinguishable).toBe(false);
    const half = pairs.map((p, i) => (i < 5 ? p.original : p.original === 'a' ? 'b' : 'a'));
    expect(scoreGuesses(pairs, half).indistinguishable).toBe(true);
  });
});

describe('style match (Requirement 3)', () => {
  it('3.2 + 3.3: identical sets score 100, the match is symmetric and within 0..100', () => {
    fc.assert(
      fc.property(texts, texts, (a, b) => {
        expect(styleMatch(a, a)).toBe(100);
        expect(styleMatch(a, b)).toBe(styleMatch(b, a));
        const s = styleMatch(a, b);
        expect(s >= 0 && s <= 100).toBe(true);
      }),
    );
  });
});
