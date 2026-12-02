// Spec notice-feeds: pure helpers that turn a provider deprecation page into notice-file lines. No IO.
import { findDeprecations } from './mask';

export type Outcome = { ok: true; html: string } | { ok: false; reason: string };
export type FeedDecision = 'write' | 'unchanged' | 'no-match-skip' | 'failed';

const BLOCK = 'p|div|tr|li|ul|ol|table|thead|tbody|tfoot|section|article|header|footer|nav|main|aside|pre|blockquote|dl|dt|dd|h[1-6]|hr|form|figure|figcaption|caption';
const NAMED: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

/** Decode a numeric code point to text; invalid or control values become a space. */
function codePoint(n: number): string {
  if (!Number.isFinite(n) || n < 32 || n > 0x10ffff || (n >= 0xd800 && n <= 0xdfff)) return ' ';
  return String.fromCodePoint(n);
}

/** One pass only, so "&amp;lt;" becomes "&lt;" and is not decoded twice. */
function decodeEntities(s: string): string {
  return s.replace(/&(?:#(\d{1,7})|#[xX]([0-9a-fA-F]{1,6})|([a-zA-Z]+));/g, (m, dec?: string, hex?: string, name?: string) => {
    if (dec !== undefined) return codePoint(parseInt(dec, 10));
    if (hex !== undefined) return codePoint(parseInt(hex, 16));
    return name !== undefined && name in NAMED ? NAMED[name] : m;
  });
}

/** Requirement 2.3: HTML to plain lines, one sentence or table row per line, no markup. */
export function htmlToLines(html: string): string[] {
  let s = html
    .replace(/<!--[\s\S]*?(?:-->|$)/g, ' ')
    .replace(/<script\b[\s\S]*?(?:<\/script\s*>|$)/gi, ' ')
    .replace(/<style\b[\s\S]*?(?:<\/style\s*>|$)/gi, ' ')
    .replace(/\s+/g, ' ') // source newlines are not line breaks; only tags and sentence ends split lines
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(new RegExp(`</?(?:${BLOCK})\\b[^>]*>`, 'gi'), '\n')
    .replace(/<\/?t[dh]\b[^>]*>/gi, ' ')
    .replace(/<\/?[a-zA-Z!][^>]*>/g, '');
  s = s.replace(/</g, ' '); // a stray "<" that never closed a tag
  s = decodeEntities(s).replace(/</g, '\u2039'); // decoded "<" must not form a tag
  const out: string[] = [];
  for (const row of s.split(/\r?\n/)) {
    for (const part of row.replace(/\s+/g, ' ').trim().split(/(?<=[.!?])\s+(?=[A-Z])/)) {
      const line = part.replace(/\s+/g, ' ').trim();
      if (line) out.push(line);
    }
  }
  return out;
}

/** Requirement 2.4: keep lines `findDeprecations` accepts for a watched model; deduplicated, first-seen order. */
export function filterLines(lines: string[], models: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const line of lines) {
    if (seen.has(line) || findDeprecations(line, models).length === 0) continue;
    seen.add(line);
    out.push(line);
  }
  return out;
}

const HEADER_URL = '# Feed: ';
const HEADER_DATE = 'Fetched: ';

/** Requirement 2.5: URL and fetch date at the top, then the kept lines. */
export function renderFeed(url: string, date: string, lines: string[]): string {
  return `${HEADER_URL}${url}\n${HEADER_DATE}${date}\n\n${lines.map((l) => `${l}\n`).join('')}`;
}

/** The kept lines of a feed file, without the two header lines; the date is never part of this. */
export function feedBody(fileText: string): string[] {
  const rows = fileText.split(/\r?\n/);
  let i = 0;
  if (rows[i]?.startsWith(HEADER_URL)) i++;
  if (rows[i]?.startsWith(HEADER_DATE)) i++;
  return rows.slice(i).filter((l) => l.trim() !== '');
}

/** Requirements 2.6, 2.7, 2.9: what to do with a fetch outcome, given the current file text (or null). */
export function decideFeed(outcome: Outcome, models: string[], existing: string | null): { decision: FeedDecision; lines: string[] } {
  if (!outcome.ok || outcome.html.trim() === '') return { decision: 'failed', lines: [] };
  const lines = filterLines(htmlToLines(outcome.html), models);
  if (lines.length === 0) return { decision: existing !== null ? 'no-match-skip' : 'write', lines };
  if (existing !== null) {
    const body = feedBody(existing);
    if (body.length === lines.length && body.every((l, i) => l === lines[i])) return { decision: 'unchanged', lines };
  }
  return { decision: 'write', lines };
}

/** Requirement 2.8: 0 if any feed was written or unchanged, otherwise 1 (including no feeds). */
export function exitCode(decisions: FeedDecision[]): 0 | 1 {
  return decisions.some((d) => d === 'write' || d === 'unchanged') ? 0 : 1;
}
