import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { buildMask, driftReport, driftScore, findDeprecations, pickProbes, verdict, wordOverlap } from '../src/core/mask';
import type { Rule } from '../src/core/persona';

const RULES: Rule[] = [
  { id: 'short', ears: 'THE reply SHALL be at most 60 words', check: { type: 'maxWords', n: 60 }, observed: 0.8, kind: 'measured' },
  { id: 'q', ears: 'THE reply SHALL end with a question', check: { type: 'endsWithQuestion' }, observed: 0.5, kind: 'measured' },
  { id: 'nolist', ears: 'THE reply SHALL NOT use a list', check: { type: 'noList' }, observed: 0.9, kind: 'measured' },
];
const reply = fc.oneof(fc.string({ maxLength: 200 }), fc.constantFrom('Sure! What would you like?', '- one\n- two', 'A long answer. '.repeat(30), 'ok'));
const replies = fc.array(reply, { minLength: 1, maxLength: 20 });

describe('probes (Requirement 1)', () => {
  it('1.1-1.3: deterministic, no duplicates, min(n, unique) items, all from the input', () => {
    fc.assert(
      fc.property(fc.array(fc.string({ maxLength: 40 }), { maxLength: 40 }), fc.integer({ min: 1, max: 20 }), fc.integer(), (msgs, n, seed) => {
        const p = pickProbes(msgs, n, seed);
        expect(pickProbes(msgs, n, seed)).toEqual(p);
        const unique = new Set(msgs.map((m) => m.trim()).filter(Boolean));
        expect(p.length).toBe(Math.min(n, unique.size));
        expect(new Set(p).size).toBe(p.length);
        for (const x of p) expect(unique.has(x)).toBe(true);
      }),
    );
  });
});

describe('drift (Requirement 3)', () => {
  it('3.3: identical replies drift 0; any replies stay within 0..100', () => {
    fc.assert(
      fc.property(replies, replies, (a, b) => {
        expect(driftScore(a, a, RULES).drift).toBe(0);
        const d = driftScore(a, b, RULES).drift;
        expect(d).toBeGreaterThanOrEqual(0);
        expect(d).toBeLessThanOrEqual(100);
      }),
    );
  });

  it('3.2: drift is symmetric (gaining a rule is as much drift as losing it)', () => {
    fc.assert(
      fc.property(replies, replies, (a, b) => {
        expect(driftScore(a, b, RULES).drift).toBe(driftScore(b, a, RULES).drift);
      }),
    );
  });

  it('3.4: the verdict follows the noise floor', () => {
    expect(verdict(9, 5, 1)).toBe('stable');
    expect(verdict(12, 5, 1)).toBe('watch');
    expect(verdict(21, 5, 1)).toBe('drifted');
    expect(verdict(30, 18, 1)).toBe('watch'); // noisy model: 30 is not above twice its noise
    expect(verdict(37, 18, 1)).toBe('drifted');
  });

  it('3.6: never "stable" when fewer than half the probes answered', () => {
    fc.assert(
      fc.property(fc.double({ min: 0, max: 100, noNaN: true }), fc.double({ min: 0, max: 100, noNaN: true }), fc.double({ min: 0, max: 0.4999, noNaN: true }), (d, noise, answered) => {
        expect(verdict(d, noise, answered)).toBe('unchecked');
      }),
    );
  });

  it('3.2: wording overlap is 1 for identical text, symmetric, and within 0..1', () => {
    fc.assert(
      fc.property(reply, reply, (a, b) => {
        if (/[\p{L}\p{N}]/u.test(a)) expect(wordOverlap(a, a)).toBe(1);
        expect(wordOverlap(a, b)).toBe(wordOverlap(b, a));
        expect(wordOverlap(a, b)).toBeGreaterThanOrEqual(0);
        expect(wordOverlap(a, b)).toBeLessThanOrEqual(1);
      }),
    );
  });

  it('3.2: a model that keeps the rules and the style but words things differently is not called stable (found with a real model swap)', () => {
    const probes = ['p1', 'p2', 'p3', 'p4'];
    const pass1 = ['A slipping chain is often a worn chain. Want me to check it?', 'Yes, we sell kids helmets in three sizes. Which size?', 'Service it every six months. Shall I book you in?', 'Returns are fine within 30 days. Do you have the receipt?'];
    const pass2 = ['A slipping chain is usually a worn chain. Want me to look at it?', 'Yes, we sell kids helmets in three sizes. What size?', 'Service it every six months. Should I book you in?', 'Returns are fine within 30 days. Got the receipt?'];
    const other = ['Chains slip when cassettes wear down or tension is off. Could you bring it by?', "Absolutely, children's helmets are stocked near the front. How old is your child?", 'A tune-up twice yearly keeps things smooth. Want a reminder?', 'Lightly used saddles can come back with proof of purchase. Need a label?'];
    const mask = buildMask('m', 's', probes, pass1, pass2, RULES, 'x');
    if ('error' in mask) throw new Error(mask.error);
    expect(driftReport(mask, pass2).verdict).toBe('stable');
    expect(driftReport(mask, other).verdict).not.toBe('stable');
    expect(driftReport(mask, other).wordingDrift).toBeGreaterThan(30);
  });

  it('3.6: a mask whose own replies are missing is "unchecked", not "stable" (found while testing the CLI)', () => {
    const empty = { version: 1 as const, model: 'm', capturedAt: 'x', system: 's', probes: ['a', 'b', 'c'], replies: ['', '', ''], ruleShares: {}, rules: RULES, noise: 0 };
    expect(driftReport(empty, ['x?', 'y?', 'z?']).verdict).toBe('unchecked');
  });

  it('3.5: the report lists changed rules, largest change first', () => {
    const before = ['Short answer?', 'Another one?', 'Yes?'];
    const after = ['- a list\n- reply', 'A long answer. '.repeat(10), 'No question here.'];
    const mask = buildMask('gpt-4.1-mini', 'be brief', ['p1', 'p2', 'p3'], before, before, RULES, '2026-11-13T00:00:00Z');
    if ('error' in mask) throw new Error(mask.error);
    const r = driftReport(mask, after, RULES);
    expect(r.changed.length).toBeGreaterThan(0);
    for (let i = 1; i < r.changed.length; i++)
      expect(Math.abs(r.changed[i - 1].after - r.changed[i - 1].before)).toBeGreaterThanOrEqual(Math.abs(r.changed[i].after - r.changed[i].before));
    expect(r.verdict).toBe('drifted');
  });
});

describe('mask (Requirement 2)', () => {
  it('2.2: stores what was asked, the first replies, the rule shares and the noise between the two replays', () => {
    fc.assert(
      fc.property(fc.array(reply, { minLength: 2, maxLength: 12 }), (a) => {
        const probes = a.map((_, i) => `probe ${i}`);
        const m = buildMask('gpt-4.1-mini', 'sys', probes, a.map((x) => x || 'x'), a.map((x) => x || 'x'), RULES, '2026-11-13T00:00:00Z');
        if ('error' in m) throw new Error(m.error);
        expect(m.version).toBe(1);
        expect(m.probes).toEqual(probes);
        expect(m.noise).toBe(0); // two identical replays
        expect(Object.keys(m.ruleShares).sort()).toEqual(['nolist', 'q', 'short']);
        expect(m.rules.map((r) => r.id).sort()).toEqual(['nolist', 'q', 'short']); // self-contained: re-checkable without the app
      }),
    );
  });

  it('2.3: refuses to save a mask when fewer than half the probes were answered in either replay', () => {
    const probes = ['a', 'b', 'c', 'd'];
    const good = ['x?', 'y?', 'z?', 'w?'];
    expect(buildMask('m', 's', probes, ['x', null, null, null], good, RULES, 'now')).toHaveProperty('error');
    expect(buildMask('m', 's', probes, good, [null, null, null, 'x'], RULES, 'now')).toHaveProperty('error');
    expect(buildMask('m', 's', probes, good, ['x', 'y', null, null], RULES, 'now')).not.toHaveProperty('error');
  });
});

describe('deprecation notices (Requirement 4)', () => {
  const models = ['gpt-4o', 'gpt-4.1-mini'];
  it('4.1-4.2: reports the model and the date on lines that announce a retirement', () => {
    const text = [
      'We will deprecate gpt-4o on 2027-02-14.',
      'gpt-4.1-mini is being retired February 3, 2027 for all API users.',
      'gpt-4o is our flagship model.',
    ].join('\n');
    expect(findDeprecations(text, models)).toEqual([
      { model: 'gpt-4o', date: '2027-02-14', line: 'We will deprecate gpt-4o on 2027-02-14.' },
      { model: 'gpt-4.1-mini', date: 'February 3, 2027', line: 'gpt-4.1-mini is being retired February 3, 2027 for all API users.' },
    ]);
  });

  it('4.3: never reports a line that lacks a model or a retirement word', () => {
    const words = fc.constantFrom('the', 'model', 'gpt-4o', 'gpt-4.1-mini', 'new', 'fast', 'deprecated', 'sunset', 'today', 'is', 'end of life', 'retire');
    fc.assert(
      fc.property(fc.array(fc.array(words, { maxLength: 8 }).map((w) => w.join(' ')), { maxLength: 6 }), (lines) => {
        for (const f of findDeprecations(lines.join('\n'), models)) {
          expect(f.line.toLowerCase()).toContain(f.model);
          expect(/deprecat|retir|sunset|shut\s*down|end of life/i.test(f.line)).toBe(true);
        }
      }),
    );
  });

  it('4.3: the replacement model named on the same line is not reported as retiring (found on a real notice)', () => {
    const models = ['gpt-4o', 'gpt-4.1'];
    for (const line of [
      'We will deprecate gpt-4o on 2027-02-14. Move to gpt-4.1.',
      'gpt-4o is being retired; please migrate to gpt-4.1.',
      'gpt-4o will be shut down and replaced by gpt-4.1 on 2027-02-14.',
      'Sunsetting gpt-4o in favor of gpt-4.1.',
    ])
      expect(findDeprecations(line, models).map((d) => d.model)).toEqual(['gpt-4o']);
  });

  it('does not mistake gpt-4o-mini for gpt-4o', () => {
    expect(findDeprecations('gpt-4o-mini will be deprecated soon', ['gpt-4o'])).toEqual([]);
  });
});
