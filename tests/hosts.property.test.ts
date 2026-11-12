import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { bestValue, costPer1k, PRICES, rankHosts, saving, VALUE_MARGIN, type HostResult } from '../src/core/hosts';

const host = fc.constantFrom(...Object.keys(PRICES));
const tokens = fc.integer({ min: 0, max: 5000 });
const result: fc.Arbitrary<HostResult> = fc.record({ host, fidelity: fc.double({ min: 0, max: 100, noNaN: true }), cost: fc.double({ min: 0, max: 50, noNaN: true }), failed: fc.boolean() });

describe('cost (Requirement 2)', () => {
  it('2.3: never decreases when prompts or replies get longer, and is never negative', () => {
    fc.assert(
      fc.property(host, tokens, tokens, fc.nat(1000), fc.nat(1000), (h, i, o, di, dout) => {
        const c = costPer1k(h, i, o);
        expect(c).toBeGreaterThanOrEqual(0);
        expect(costPer1k(h, i + di, o + dout)).toBeGreaterThanOrEqual(c);
      }),
    );
  });

  it('2.4: saving is 0 against itself and positive for a cheaper host', () => {
    fc.assert(
      fc.property(fc.double({ min: 0.001, max: 100, noNaN: true }), (c) => {
        expect(saving(c, c)).toBe(0);
      }),
    );
    expect(saving(costPer1k('gpt-4o-mini', 100, 100), costPer1k('gpt-4o', 100, 100))).toBeGreaterThan(90);
  });
});

describe('ranking and best value (Requirement 3)', () => {
  it('3.1: sorted by fidelity, then cost; failed hosts left out', () => {
    fc.assert(
      fc.property(fc.array(result, { maxLength: 8 }), (rs) => {
        const ranked = rankHosts(rs);
        expect(ranked.every((r) => !r.failed)).toBe(true);
        for (let i = 1; i < ranked.length; i++) {
          const [a, b] = [ranked[i - 1], ranked[i]];
          expect(a.fidelity > b.fidelity || (a.fidelity === b.fidelity && a.cost <= b.cost)).toBe(true);
        }
      }),
    );
  });

  it('3.2: best value is within 3 points of the top, and no cheaper host also qualifies', () => {
    fc.assert(
      fc.property(fc.array(result, { minLength: 1, maxLength: 8 }), (rs) => {
        const ranked = rankHosts(rs);
        const v = bestValue(ranked);
        if (!ranked.length) {
          expect(v).toBeNull();
          return;
        }
        expect(v!.fidelity).toBeGreaterThanOrEqual(ranked[0].fidelity - VALUE_MARGIN);
        for (const r of ranked) if (r.fidelity >= ranked[0].fidelity - VALUE_MARGIN) expect(r.cost).toBeGreaterThanOrEqual(v!.cost);
      }),
    );
  });
});
