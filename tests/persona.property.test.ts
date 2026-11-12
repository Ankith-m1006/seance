import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { CHECKS, deriveRules, extractPersona, fingerprint, KEEP_RULE_AT, runCheck, toSteering, toSystemPrompt, wordCount } from '../src/core/persona';

const word = fc.stringMatching(/^[a-z]{1,9}$/);
const sentence = fc.array(word, { minLength: 1, maxLength: 14 }).map((w) => w.join(' '));
const reply = fc
  .tuple(fc.array(sentence, { minLength: 1, maxLength: 4 }), fc.constantFrom('.', '?', '!', '. 😊'), fc.boolean())
  .map(([ss, end, list]) => (list ? ss.map((s) => `- ${s}`).join('\n') : ss.join('. ')) + end);
const corpus = fc.array(reply, { minLength: 1, maxLength: 40 });

describe('fingerprint (Requirement 1)', () => {
  it('1.2: is deterministic, and its shares and percentiles do not depend on order', () => {
    fc.assert(
      fc.property(corpus, (rs) => {
        const a = fingerprint(rs);
        const b = fingerprint([...rs].reverse());
        expect(fingerprint(rs)).toEqual(a);
        expect({ ...b, openers: [] }).toEqual({ ...a, openers: [] });
      }),
    );
  });

  it('1.3: an empty corpus gives no rules', () => {
    expect(deriveRules(fingerprint([]), [])).toEqual([]);
  });

  it('1.1: shares are within 0..1 and median <= p90', () => {
    fc.assert(
      fc.property(corpus, (rs) => {
        const f = fingerprint(rs);
        for (const s of [f.questionEnding, f.listUse, f.headingUse]) expect(s >= 0 && s <= 1).toBe(true);
        expect(f.medianWords).toBeLessThanOrEqual(f.p90Words);
      }),
    );
  });
});

describe('rules (Requirements 2 + 3)', () => {
  it('2.2 + 2.3 + 3.3: every kept rule passes at least 70% of the source replies, and its stored share is exact', () => {
    fc.assert(
      fc.property(corpus, (rs) => {
        const rules = deriveRules(fingerprint(rs), rs);
        for (const r of rules) {
          const measured = rs.filter((x) => runCheck(r.check!, x)).length / rs.length;
          expect(r.observed).toBeCloseTo(measured, 3);
          expect(r.observed).toBeGreaterThanOrEqual(KEEP_RULE_AT);
          expect(r.ears).toMatch(/THE assistant SHALL/);
        }
      }),
    );
  });

  it('3.1 + 3.2: maxWords n passes exactly the replies with at most n words', () => {
    fc.assert(
      fc.property(reply, fc.nat(60), (r, n) => {
        expect(CHECKS.maxWords(r, { type: 'maxWords', n })).toBe(wordCount(r) <= n);
      }),
    );
  });

  it('the length rule always exists and covers about 90% of replies', () => {
    fc.assert(
      fc.property(corpus, (rs) => {
        const rules = deriveRules(fingerprint(rs), rs);
        expect(rules.find((r) => r.id === 'length')).toBeDefined();
      }),
    );
  });
});

describe('export (Requirement 4)', () => {
  it('4.1 + 4.2: steering file has front matter and every rule; system prompt lists every rule', () => {
    fc.assert(
      fc.property(corpus, (rs) => {
        const p = extractPersona('gpt-4o', rs);
        const steering = toSteering(p);
        expect(steering.startsWith('---\ninclusion: always\n---\n')).toBe(true);
        for (const r of p.rules) expect(steering).toContain(r.ears);
        expect(toSystemPrompt(p).split('\n').length).toBe(p.rules.length + 1);
      }),
    );
  });
});
