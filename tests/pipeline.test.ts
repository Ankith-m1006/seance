import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { cleanAndSummarise, WEAK_PERSONA_BELOW } from '../src/core/pipeline';
import type { Exchange } from '../src/core/types';

const ex = fc.record({ conversationId: fc.constantFrom('a', 'b', 'c'), context: fc.string(), reply: fc.string() }) as fc.Arbitrary<Exchange>;

describe('summary (Requirement 4)', () => {
  it('4.1 + 4.3: counts replies, shows at most 5 samples and flags a weak persona', () => {
    fc.assert(
      fc.property(fc.array(ex, { maxLength: 40 }), (exchanges) => {
        const convs = ['a', 'b', 'c'].map((id) => ({ id, messages: [] }));
        const { summary } = cleanAndSummarise(convs, exchanges);
        expect(summary.replies).toBe(exchanges.length);
        expect(summary.sample.length).toBe(Math.min(5, exchanges.length));
        expect(summary.weak).toBe(exchanges.length < WEAK_PERSONA_BELOW);
        expect(summary.conversations).toBe(new Set(exchanges.map((e) => e.conversationId)).size);
      }),
    );
  });

  it('3.3: the cleaned corpus contains no email that was in the input', () => {
    const { exchanges } = cleanAndSummarise([{ id: 'a', messages: [] }], [{ conversationId: 'a', context: 'mail me at sam@example.com', reply: 'Sure, sam@example.com noted.' }]);
    expect(JSON.stringify(exchanges)).not.toContain('sam@example.com');
  });
});
