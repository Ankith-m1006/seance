import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { luhn, scrub } from '../src/core/scrub';

// Words that can never look like personal data: letters only, no digits, no @, no dots.
const word = fc.stringMatching(/^[a-z]{1,10}$/);
const plain = fc.array(word, { minLength: 0, maxLength: 20 }).map((w) => w.join(' '));

const email = fc.tuple(fc.stringMatching(/^[a-z][a-z0-9._]{0,10}[a-z0-9]$/), fc.stringMatching(/^[a-z]{2,10}$/), fc.constantFrom('com', 'org', 'in', 'io')).map(([u, d, t]) => `${u}@${d}.${t}`);
const phone = fc.tuple(fc.constantFrom('+91 ', '+1 ', ''), fc.stringMatching(/^[1-9]\d{9}$/)).map(([cc, n]) => `${cc}${n.slice(0, 5)} ${n.slice(5)}`);
const ip = fc.tuple(fc.nat(255), fc.nat(255), fc.nat(255), fc.nat(255)).map((p) => p.join('.'));
const url = fc.tuple(fc.stringMatching(/^[a-z]{2,10}$/), fc.stringMatching(/^[a-z]{1,8}$/)).map(([h, p]) => `https://${h}.com/${p}`);
// Luhn-valid 16-digit card numbers
const card = fc.stringMatching(/^4\d{14}$/).map((body) => {
  for (let d = 0; d <= 9; d++) if (luhn(body + d)) return `${body.slice(0, 4)} ${body.slice(4, 8)} ${body.slice(8, 12)} ${body.slice(12)}${d}`;
  return body;
});

const pii = fc.oneof(
  email.map((v) => ({ v, t: 'EMAIL' as const })),
  phone.map((v) => ({ v, t: 'PHONE' as const })),
  ip.map((v) => ({ v, t: 'IP' as const })),
  url.map((v) => ({ v, t: 'URL' as const })),
  card.map((v) => ({ v, t: 'CARD' as const })),
);

describe('scrub (Requirement 3)', () => {
  it('3.5: leaves text with no personal data unchanged', () => {
    fc.assert(fc.property(plain, (t) => scrub(t).text === t));
  });

  it('3.4: is idempotent', () => {
    fc.assert(
      fc.property(fc.array(fc.oneof(plain, email, phone, ip, url, card), { maxLength: 8 }), (parts) => {
        const once = scrub(parts.join(' ')).text;
        expect(scrub(once).text).toBe(once);
      }),
    );
  });

  it('3.1 + 3.6: removes every injected item and counts each one by type', () => {
    fc.assert(
      fc.property(fc.array(fc.tuple(plain, pii), { minLength: 1, maxLength: 6 }), plain, (pairs, tail) => {
        const text = pairs.map(([w, p]) => `${w} ${p.v} .`).join(' ') + ' ' + tail;
        const r = scrub(text);
        for (const [, p] of pairs) expect(r.text).not.toContain(p.v);
        const want: Record<string, number> = {};
        for (const [, p] of pairs) want[p.t] = (want[p.t] ?? 0) + 1;
        for (const [t, n] of Object.entries(want)) expect(r.counts[t as keyof typeof r.counts]).toBe(n);
      }),
    );
  });

  it('3.2: replaces names from the private list, whole words only, any case', () => {
    fc.assert(
      fc.property(fc.stringMatching(/^[A-Z][a-z]{2,8}$/), plain, (name, t) => {
        const r = scrub(`${t} ${name.toLowerCase()} ${name}ish ${name}`, [name]);
        expect(r.counts.NAME).toBe(2);
        expect(r.text).toContain(`${name}ish`);
      }),
    );
  });

  it('keeps long numbers that are not valid card numbers (order ids)', () => {
    expect(scrub('Order 1234567812345678 shipped').counts.CARD).toBe(0);
  });
});
