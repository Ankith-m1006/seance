// Spec notice-feeds: the IO side of `npm run watch -- fetch`. The fetch function is injected so tests run offline.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { decideFeed, exitCode, renderFeed, type FeedDecision, type Outcome } from '../src/core/feeds';

export type FetchLike = (url: string, init: { signal: AbortSignal; headers: Record<string, string> }) => Promise<{ ok: boolean; status: number; text(): Promise<string> }>;
export type Feed = { provider: string; url: string };

export const FEED_TIMEOUT_MS = 20000;
export const PROVIDER_RE = /^[a-z0-9-]+$/;

/** One attempt, no retry: the next run is the retry. Every failure becomes { ok: false, reason }. */
export async function fetchPage(url: string, fetchFn: FetchLike, timeoutMs = FEED_TIMEOUT_MS): Promise<Outcome> {
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), timeoutMs);
  try {
    const r = await fetchFn(url, { signal: ac.signal, headers: { 'User-Agent': 'seance-watch/1.0' } });
    if (r.status !== 200) return { ok: false, reason: `HTTP ${r.status}` };
    return { ok: true, html: await r.text() };
  } catch (e) {
    return { ok: false, reason: ac.signal.aborted ? `timeout after ${timeoutMs / 1000}s` : e instanceof Error ? e.message : 'network error' };
  } finally {
    clearTimeout(timer);
  }
}

const readJson = <T>(p: string, fallback: T): T => (existsSync(p) ? (JSON.parse(readFileSync(p, 'utf8')) as T) : fallback);

/** Runs every feed in <root>/watch/feeds.json and returns the exit code. Writes a feed file only on decision 'write'. */
export async function runFetch(root: string, fetchFn: FetchLike, today = new Date().toISOString().slice(0, 10), timeoutMs = FEED_TIMEOUT_MS): Promise<number> {
  const watch = join(root, 'watch');
  const feedsPath = join(watch, 'feeds.json');
  if (!existsSync(feedsPath)) {
    console.error('No watch/feeds.json found; nothing to fetch.');
    return 1;
  }
  const feeds = readJson<Feed[]>(feedsPath, []);
  const models = readJson<string[]>(join(watch, 'models.json'), []);
  const dir = join(watch, 'notices');
  const decisions: FeedDecision[] = [];
  for (const feed of feeds) {
    if (typeof feed?.provider !== 'string' || !PROVIDER_RE.test(feed.provider) || typeof feed.url !== 'string') {
      console.error(`skipped feed with invalid provider name: ${JSON.stringify(feed?.provider)}`);
      decisions.push('failed');
      continue;
    }
    const file = join(dir, `feed-${feed.provider}.md`);
    const existing = existsSync(file) ? readFileSync(file, 'utf8') : null;
    const outcome = await fetchPage(feed.url, fetchFn, timeoutMs);
    const { decision, lines } = decideFeed(outcome, models, existing);
    decisions.push(decision);
    if (decision === 'write') {
      mkdirSync(dir, { recursive: true });
      writeFileSync(file, renderFeed(feed.url, today, lines));
    }
    const status = decision === 'write' ? `fetched (${lines.length} lines)` : decision === 'unchanged' ? 'unchanged' : decision === 'no-match-skip' ? 'no matching lines (skipped)' : `failed: ${outcome.ok ? 'empty page' : outcome.reason}`;
    console.log(`${feed.provider}: ${status}`);
  }
  return exitCode(decisions);
}
