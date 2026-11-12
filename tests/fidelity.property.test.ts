import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { compareFidelity, fallingShort, MAX_EXAMPLES, tunedPrompt } from '../src/core/fidelity';
import { extractPersona, runCheck } from '../src/core/persona';

const word = fc.stringMatching(/^[a-z]{1,9}$/);
const sentence = fc.array(word, { minLength: 1, maxLength: 14 }).map((w) => w.join(' '));
const reply = fc
  .tuple(fc.array(sentence, { minLength: 1, maxLength: 4 }), fc.constantFrom('.', '?', '!', '. 😊'), fc.boolean())
  .map(([ss, end, list]) => (list ? ss.map((s) => `- ${s}`).join('\n') : ss.join('. ')) + end);
const corpus = fc.array(reply, { minLength: 3, maxLength: 30 });

describe('fidelity (Requirement 2)', () => {
  it('2.3: the originals score 100 against themselves', () => {
    fc.assert(
      fc.property(corpus, (rs) => {
        const p = extractPersona('m', rs);
        if (p.rules.length) expect(compareFidelity(p.rules, rs, rs).score).toBe(100);
      }),
    );
  });

  it('2.2: the score stays within 0..100 for any ported replies', () => {
    fc.assert(
      fc.property(corpus, corpus, (orig, ported) => {
        const { score } = compareFidelity(extractPersona('m', orig).rules, orig, ported);
        expect(score >= 0 && score <= 100).toBe(true);
      }),
    );
  });

  it('2.4: replacing a ported reply with one that passes a subset of its rules never raises the score', () => {
    fc.assert(
      fc.property(corpus, corpus, fc.nat(), (orig, ported, i) => {
        const rules = extractPersona('m', orig).rules.filter((r) => r.check);
        const passes = (x: string) => rules.map((r) => runCheck(r.check!, x));
        const k = i % ported.length;
        const target = passes(ported[k]);
        // any candidate whose passing rules are a subset of the replaced reply's rules is "worse or equal"
        const worse = [...orig, ...ported].find((c) => passes(c).every((ok, idx) => !ok || target[idx]));
        if (!worse) return;
        const before = compareFidelity(rules, orig, ported).score;
        const after = compareFidelity(rules, orig, ported.map((r, j) => (j === k ? worse : r))).score;
        expect(after).toBeLessThanOrEqual(before);
      }),
    );
  });

  it('3.1: a rule at or above its original share is never falling short', () => {
    fc.assert(
      fc.property(corpus, corpus, (orig, ported) => {
        const { perRule } = compareFidelity(extractPersona('m', orig).rules, orig, ported);
        for (const r of fallingShort(perRule)) expect(r.ported).toBeLessThan(r.original - 0.1);
      }),
    );
  });
});

describe('tuning (Requirement 3.2)', () => {
  it('the tuned prompt stresses every short rule and shows at most 3 examples', () => {
    fc.assert(
      fc.property(corpus, corpus, (orig, ported) => {
        const p = extractPersona('m', orig);
        const { perRule } = compareFidelity(p.rules, orig, ported);
        const short = fallingShort(perRule);
        const prompt = tunedPrompt(p, short, orig);
        for (const r of short) expect(prompt).toContain(r.ears);
        expect((prompt.match(/^Example \d+:/gm) ?? []).length).toBeLessThanOrEqual(short.length ? MAX_EXAMPLES : 0);
      }),
    );
  });
});
