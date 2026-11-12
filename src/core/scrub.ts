import type { PiiCounts, PiiType } from './types';

export const emptyCounts = (): PiiCounts => ({ EMAIL: 0, PHONE: 0, CARD: 0, IP: 0, URL: 0, NAME: 0 });

/** Luhn check, so long numbers that are not card numbers (order ids, timestamps) are left alone. */
export function luhn(digits: string): boolean {
  let sum = 0;
  let dbl = false;
  for (let i = digits.length - 1; i >= 0; i--) {
    let d = digits.charCodeAt(i) - 48;
    if (dbl) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
    dbl = !dbl;
  }
  return digits.length >= 12 && sum % 10 === 0;
}

/**
 * A card number can sit right after another number ("call 5 4000 0000 0000 0002"), so the digit run the
 * regex finds may start too early. Try every start point after a separator and keep the longest Luhn-valid tail.
 * Found by the idempotence property: "0.0.0.1 4000 0000 0000 0002" leaked the card on the first pass.
 * Returns the untouched prefix, or null when the run holds no card number.
 */
function cardTail(run: string): string | null {
  const starts = [0];
  for (let i = 1; i < run.length; i++) if ((run[i - 1] === ' ' || run[i - 1] === '-') && run[i] >= '0' && run[i] <= '9') starts.push(i);
  for (const s of starts) {
    const digits = run.slice(s).replace(/\D/g, '');
    if (digits.length >= 13 && digits.length <= 19 && luhn(digits)) return run.slice(0, s);
  }
  return null;
}

interface Rule {
  type: PiiType;
  re: RegExp;
  ok?: (m: string) => boolean;
  split?: (m: string) => string | null;
}

const digitCount = (m: string) => m.replace(/\D/g, '').length;

// Order matters: emails, then links (both contain dots and digits), then IPs, cards, phones.
const RULES: Rule[] = [
  // Emails before links: "a0@www.com" and "www.0@aa.com" are emails, and the link rule used to grab their
  // "www." part first, leaking the rest (found by the "no PII left" property at 3,000 runs).
  { type: 'EMAIL', re: /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g },
  { type: 'URL', re: /\b(?:https?:\/\/|www\.)[^\s<>()"']+[^\s<>()"'.,;:!?]/gi },
  { type: 'IP', re: /\b(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(?:25[0-5]|2[0-4]\d|1?\d?\d)\b/g },
  { type: 'CARD', re: /\b\d(?:[ -]?\d){12,22}\b/g, split: cardTail },
  // Phone: optional +country code, then digit groups joined by ONE space or hyphen (or wrapped in brackets).
  // A single separator matters: "+91 10000 00000 . 10000 00000" is two numbers, not one 20-digit run.
  {
    type: 'PHONE',
    re: /(?<![\w+])\+?\d{1,5}(?:[ -]?\(?\d{2,5}\)?){1,4}(?![\w])/g,
    ok: (m) => digitCount(m) >= 10 && digitCount(m) <= 15,
  },
];

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Requirement 3: replace personal data with typed placeholders, on the device.
 * Placeholders like [EMAIL] never match any rule again, so scrubbing is idempotent (3.4).
 */
export function scrub(text: string, names: string[] = []): { text: string; counts: PiiCounts } {
  const counts = emptyCounts();
  let out = text;
  for (const rule of RULES) {
    out = out.replace(rule.re, (m) => {
      if (rule.split) {
        const prefix = rule.split(m);
        if (prefix === null) return m;
        counts[rule.type]++;
        return `${prefix}[${rule.type}]`;
      }
      if (rule.ok && !rule.ok(m)) return m;
      counts[rule.type]++;
      return `[${rule.type}]`;
    });
  }
  const clean = names.map((n) => n.trim()).filter((n) => n.length >= 2).sort((a, b) => b.length - a.length);
  if (clean.length) {
    const re = new RegExp(`(?<![\\p{L}\\p{N}])(?:${clean.map(escapeRe).join('|')})(?![\\p{L}\\p{N}])`, 'giu');
    out = out.replace(re, () => {
      counts.NAME++;
      return '[NAME]';
    });
  }
  return { text: out, counts };
}

export function addCounts(a: PiiCounts, b: PiiCounts): PiiCounts {
  const r = emptyCounts();
  for (const k of Object.keys(r) as PiiType[]) r[k] = a[k] + b[k];
  return r;
}
