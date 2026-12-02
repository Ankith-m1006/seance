// Spec notice-feeds, task 1: bug condition exploration. Written against the planned src/core/feeds.ts API.
// On unfixed code these tests FAIL (module and `fetch` command are missing); they pass once the fix is in.
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

const root = resolve(__dirname, '..');
const fixture = (name: string) => readFileSync(resolve(root, 'fixtures/feeds', name), 'utf8');
const loadFeeds = () => import('../src/core/feeds');

const MODELS = ['gpt-4o', 'gpt-4.1-mini', 'gpt-4.1', 'gpt-4o-mini'];
const word = fc.stringMatching(/^[a-z]{2,8}$/);
const noise = fc.array(word, { minLength: 0, maxLength: 6 }).map((w) => w.join(' '));
const wrap = fc.constantFrom(
  (t: string) => `<p>${t}</p>`,
  (t: string) => `<table><tr><td>${t}</td></tr></table>`,
  (t: string) => `<ul><li>${t}</li></ul>`,
  (t: string) => `<div>${t}</div>`,
);

describe('notice-feeds bug condition exploration (Property 1)', () => {
  it('a retirement line for a watched model reaches the feed body, with URL and date at the top', async () => {
    const { decideFeed, renderFeed } = await loadFeeds();
    await fc.assert(
      fc.asyncProperty(
        fc.constantFrom(...MODELS),
        fc.constantFrom('2026-11-30', '2027-01-15'),
        noise,
        noise,
        wrap,
        async (model, shutdown, before, after, w) => {
          const line = `${model} is deprecated and will shut down on ${shutdown}`;
          const html = `<html><body><p>${before}</p>${w(line)}<p>${after}</p></body></html>`;
          const { decision, lines } = decideFeed({ ok: true, html }, MODELS, null);
          expect(decision).toBe('write');
          expect(lines.some((l: string) => l.includes(line))).toBe(true);
          const text = renderFeed('https://example.test/deprecations', '2026-01-02', lines);
          expect(text.startsWith('# Feed: https://example.test/deprecations')).toBe(true);
          expect(text).toContain('2026-01-02');
        },
      ),
      { numRuns: 50 },
    );
  });

  it('fixture: the OpenAI retirement row is kept for gpt-4o-mini', async () => {
    const { htmlToLines, filterLines } = await loadFeeds();
    const kept: string[] = filterLines(htmlToLines(fixture('openai.sample.html')), ['gpt-4o-mini']);
    expect(kept.some((l) => /gpt-4o-mini/.test(l) && /deprecated/.test(l) && /2026-11-30/.test(l))).toBe(true);
    expect(kept.join('\n')).not.toMatch(/LEAK/);
  });

  it('prefix case: models [gpt-4o] drops a line that only names gpt-4o-mini', async () => {
    const { filterLines } = await loadFeeds();
    const kept: string[] = filterLines(
      ['gpt-4o-mini is deprecated, shutdown 2026-11-30', 'gpt-4o is deprecated, shutdown 2026-09-01'],
      ['gpt-4o'],
    );
    expect(kept).toEqual(['gpt-4o is deprecated, shutdown 2026-09-01']);
  });

  it('zero-match page with an existing file never produces write', async () => {
    const { decideFeed, htmlToLines } = await loadFeeds();
    const html = fixture('gemini.sample.html');
    expect(htmlToLines(html).length).toBeGreaterThan(0);
    const existing = '# Feed: https://example.test\nFetched: 2026-01-01\n\ngpt-4o is deprecated 2026-09-01\n';
    const { decision } = decideFeed({ ok: true, html }, ['gpt-4o-mini'], existing);
    expect(decision).toBe('no-match-skip');
  });
});

describe('notice-feeds bug condition: the fetch command', () => {
  it('`npm run watch -- fetch` is a known command (does not print usage / exit 2)', () => {
    // Run the local vite-node with node directly: skips the `npx` lookup and the extra cmd shell (about 3 s of startup).
    const r = spawnSync(process.execPath, [resolve(root, 'node_modules/vite-node/vite-node.mjs'), 'scripts/watch.ts', 'fetch', '--help-probe'], {
      cwd: root,
      encoding: 'utf8',
      timeout: 60_000,
      env: { ...process.env, SEANCE_FEEDS_PROBE: '1' },
    });
    const out = `${r.stdout}${r.stderr}`;
    // Unfixed: usage text and exit 2. Fixed: any other exit code (0 or 1) and no usage text.
    expect(r.status).not.toBe(2);
    expect(out).not.toMatch(/usage/i);
    // The probe stub, not the network, answered every feed.
    expect(out).toMatch(/network disabled by SEANCE_FEEDS_PROBE/);
  }, 90_000);
});

// ---------------------------------------------------------------------------------------------
// Spec notice-feeds, task 3.3: properties P2-P7, unit tests and offline integration tests.
// ---------------------------------------------------------------------------------------------
import { existsSync, mkdirSync, mkdtempSync, readFileSync as readFile, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, vi } from 'vitest';
import { PROVIDER_RE, runFetch, type FetchLike } from '../scripts/fetch-feeds';
import { decideFeed, exitCode, feedBody, filterLines, htmlToLines, renderFeed, type FeedDecision, type Outcome } from '../src/core/feeds';
import { findDeprecations } from '../src/core/mask';

const URL_ = 'https://example.test/deprecations';
const RETIRE = ['deprecated', 'retired', 'shutdown', 'sunset'];
const uniqueWords = (min: number, max: number) => fc.uniqueArray(word, { minLength: min, maxLength: max });
const lineFor = (model: string, w: string) => `${model} is deprecated ${w}`;
const asHtml = (lines: string[]) => `<html><body>${lines.map((l) => `<p>${l}</p>`).join('')}</body></html>`;

// P2 -------------------------------------------------------------------------------------------
const LEAK = 'zzleakzz';
const htmlPiece = fc.oneof(
  word,
  fc.constantFrom('<p>', '</p>', '<div class="a">', '</div>', '<br>', '<br/>', '<tr><td>', '</td></tr>', '<b>', '</i>', '<!doctype html>'),
  fc.constantFrom('<scr', '<div', '</', '<', 'a < b', '<<p>>', '<a href="x"', '<!-', '<img src=x onerror=y'),
  fc.constantFrom('&amp;', '&lt;', '&gt;', '&quot;', '&apos;', '&nbsp;', '&#60;', '&#x3C;', '&#x27;', '&lt;div&gt;', '&lt;script&gt;', '&amp;lt;b&amp;gt;', '&bogus;', '&#0;', '&#xD800;'),
  word.map((w) => `<script>var a = "${LEAK} ${w}";</script>`),
  word.map((w) => `<script type="x">${LEAK} ${w}</script >`),
  word.map((w) => `<style>.a { color: red } ${LEAK} ${w}</style>`),
  word.map((w) => `<!-- ${w} -->`),
);
// Well-formed surroundings only: an unclosed fragment such as "<scr" legitimately swallows following text up to the next ">".
const cleanPiece = fc.oneof(
  word,
  fc.constantFrom('<p>', '</p>', '<div class="a">', '</div>', '<br>', '<tr><td>', '</td></tr>', '<b>', '</i>', '&amp;', '&lt;div&gt;', '&nbsp;', '&#x27;'),
  word.map((w) => `<script>var a = "${LEAK} ${w}";</script>`),
  word.map((w) => `<style>.a { color: red } ${LEAK} ${w}</style>`),
  word.map((w) => `<!-- ${w} -->`),
);
const arbCleanHtml = fc.array(cleanPiece, { maxLength: 15 }).map((p) => p.join(' '));
const arbHtml = fc.tuple(fc.array(htmlPiece, { maxLength: 25 }), fc.constantFrom('', ' ', '\n')).map(([p, sep]) => p.join(sep));

describe('P2: htmlToLines output contains no markup', () => {
  /** **Validates: Requirements 2.3** */
  it('no line matches <[a-zA-Z/!] and script/style text never appears', () => {
    fc.assert(
      fc.property(arbHtml, (html) => {
        const lines = htmlToLines(html);
        for (const l of lines) {
          expect(l).not.toMatch(/<[a-zA-Z/!]/);
          expect(l.trim()).toBe(l);
          expect(l).not.toBe('');
        }
        expect(lines.join('\n')).not.toContain(LEAK);
      }),
      { numRuns: 300 },
    );
  });
});

// P3 -------------------------------------------------------------------------------------------
const lineToken = fc.oneof(word, fc.constantFrom(...MODELS), fc.constantFrom(...RETIRE));
const arbLine = fc.array(lineToken, { minLength: 1, maxLength: 8 }).map((t) => t.join(' '));

describe('P3: every kept line names a watched model', () => {
  /** **Validates: Requirements 2.4** */
  it('kept iff findDeprecations is non-empty; order preserved, duplicates dropped', () => {
    fc.assert(
      fc.property(fc.array(arbLine, { maxLength: 15 }), fc.subarray(MODELS, { minLength: 1 }), (lines, models) => {
        const kept = filterLines(lines, models);
        for (const k of kept) expect(findDeprecations(k, models).length).toBeGreaterThan(0);
        const expected = [...new Set(lines.filter((l) => findDeprecations(l, models).length > 0))];
        expect(kept).toEqual(expected);
      }),
      { numRuns: 200 },
    );
  });

  /** **Validates: Requirements 2.4** */
  it('gpt-4o never keeps a line that only names gpt-4o-mini', () => {
    fc.assert(
      fc.property(fc.constantFrom(...RETIRE), word, (r, w) => {
        expect(filterLines([`gpt-4o-mini is ${r} ${w}`], ['gpt-4o'])).toEqual([]);
      }),
    );
  });
});

// P4 + P5 --------------------------------------------------------------------------------------
describe('P4: idempotence', () => {
  /** **Validates: Requirements 2.6** */
  it('same HTML twice: second decision is unchanged (any later date), file is byte-identical when re-rendered', () => {
    fc.assert(
      fc.property(fc.constantFrom(...MODELS), word, arbCleanHtml, arbCleanHtml, (model, w, a, b) => {
        const html = `${a}<p>${lineFor(model, w)}</p>${b}`;
        const first = decideFeed({ ok: true, html }, MODELS, null);
        expect(first.decision).toBe('write');
        const file1 = renderFeed(URL_, '2026-01-01', first.lines);
        const second = decideFeed({ ok: true, html }, MODELS, file1);
        expect(second.decision).toBe('unchanged');
        expect(second.lines).toEqual(first.lines);
        expect(renderFeed(URL_, '2026-01-01', second.lines)).toBe(file1);
      }),
      { numRuns: 100 },
    );
  });

  /** **Validates: Requirements 2.6** */
  it('same HTML twice never yields write on the second run, even with no kept lines', () => {
    fc.assert(
      fc.property(arbHtml, (html) => {
        const first = decideFeed({ ok: true, html }, MODELS, null);
        if (first.decision === 'failed') return;
        const file1 = renderFeed(URL_, '2026-01-01', first.lines);
        expect(decideFeed({ ok: true, html }, MODELS, file1).decision).not.toBe('write');
      }),
      { numRuns: 100 },
    );
  });

  /** **Validates: Requirements 2.6** */
  it('filterLines is idempotent', () => {
    fc.assert(
      fc.property(fc.array(arbLine, { maxLength: 15 }), (lines) => {
        const once = filterLines(lines, MODELS);
        expect(filterLines(once, MODELS)).toEqual(once);
      }),
    );
  });

  /** **Validates: Requirements 2.3** — htmlToLines is deterministic (not claimed stable on its own output, which can hold entity-like text). */
  it('htmlToLines gives the same result for the same HTML', () => {
    fc.assert(
      fc.property(arbHtml, (html) => {
        expect(htmlToLines(html)).toEqual(htmlToLines(html));
      }),
    );
  });
});

describe('P5: unchanged content is not rewritten', () => {
  /** **Validates: Requirements 2.6** */
  it('same kept lines with different header dates give unchanged; different lines give write', () => {
    fc.assert(
      fc.property(
        uniqueWords(1, 6),
        word,
        fc.constantFrom('2026-01-01', '2026-06-30'),
        fc.constantFrom('2027-02-02', '2028-12-31'),
        fc.constantFrom(...MODELS),
        (words, extra, d1, d2, model) => {
          const body = words.map((w) => lineFor(model, w));
          const file = renderFeed(URL_, d1, body);
          expect(feedBody(file)).toEqual(body);
          expect(feedBody(renderFeed(URL_, d2, body))).toEqual(body);
          expect(decideFeed({ ok: true, html: asHtml(body) }, MODELS, file).decision).toBe('unchanged');
          const added = lineFor(model, `${extra}${words.join('')}x`);
          expect(decideFeed({ ok: true, html: asHtml([...body, added]) }, MODELS, file)).toEqual({ decision: 'write', lines: [...body, added] });
          expect(decideFeed({ ok: true, html: asHtml(body.slice(1).length ? body.slice(1) : [added]) }, MODELS, file).decision).toBe('write');
        },
      ),
      { numRuns: 100 },
    );
  });
});

// P6 -------------------------------------------------------------------------------------------
const arbExisting = fc.tuple(uniqueWords(0, 4), fc.constantFrom(...MODELS)).map(([ws, m]) => renderFeed(URL_, '2026-01-01', ws.map((w) => lineFor(m, w))));
const arbFailure = fc.oneof(
  word.map((reason): Outcome => ({ ok: false, reason })),
  fc.constantFrom('', ' ', '\n\t  ').map((html): Outcome => ({ ok: true, html })),
);
const zeroMatchHtml = uniqueWords(1, 5).map((ws) => asHtml(ws.map((w) => `${w} notes only`)));

describe('P6: failures and empty matches never destroy a file', () => {
  /** **Validates: Requirements 2.7, 2.9** */
  it('failure never writes; with or without a file it is failed', () => {
    fc.assert(
      fc.property(arbFailure, fc.option(arbExisting, { nil: null }), (outcome, existing) => {
        expect(decideFeed(outcome, MODELS, existing)).toEqual({ decision: 'failed', lines: [] });
      }),
    );
  });

  /** **Validates: Requirements 2.9** */
  it('zero kept lines: no-match-skip when a file exists, header-only write when none', () => {
    fc.assert(
      fc.property(zeroMatchHtml, arbExisting, (html, existing) => {
        expect(decideFeed({ ok: true, html }, MODELS, existing)).toEqual({ decision: 'no-match-skip', lines: [] });
        const fresh = decideFeed({ ok: true, html }, MODELS, null);
        expect(fresh).toEqual({ decision: 'write', lines: [] });
        expect(feedBody(renderFeed(URL_, '2026-01-01', fresh.lines))).toEqual([]);
      }),
    );
  });
});

// P7 -------------------------------------------------------------------------------------------
describe('P7: exit code', () => {
  /** **Validates: Requirements 2.2, 2.8** */
  it('0 iff at least one write or unchanged, otherwise 1 (including the empty list)', () => {
    const d = fc.constantFrom<FeedDecision>('write', 'unchanged', 'no-match-skip', 'failed');
    fc.assert(
      fc.property(fc.array(d, { maxLength: 10 }), (ds) => {
        expect(exitCode(ds)).toBe(ds.some((x) => x === 'write' || x === 'unchanged') ? 0 : 1);
      }),
    );
    expect(exitCode([])).toBe(1);
  });
});

// Unit tests -----------------------------------------------------------------------------------
describe('unit: fixtures convert to plain lines', () => {
  const names = ['openai', 'anthropic', 'gemini'];
  for (const n of names) {
    it(`${n}: no tags, no script/style/comment text`, () => {
      const lines = htmlToLines(fixture(`${n}.sample.html`));
      expect(lines.length).toBeGreaterThan(0);
      for (const l of lines) expect(l).not.toMatch(/<[a-zA-Z/!]/);
      expect(lines.join('\n')).not.toMatch(/LEAK/);
    });
  }

  it('openai: one table row per line and entities decoded', () => {
    const lines = htmlToLines(fixture('openai.sample.html'));
    expect(lines).toContain('gpt-4o-mini deprecated shutdown 2026-11-30 move to gpt-5-mini');
    expect(lines).toContain('We announce changes here & keep this page current.');
    expect(lines.some((l) => l.startsWith("Developers' note"))).toBe(true);
    expect(lines.filter((l) => l.includes('gpt-4o-mini')).length).toBe(2);
  });

  it('anthropic: entities decoded, gpt-4o kept and gpt-4o-mini line dropped for [gpt-4o]', () => {
    const lines = htmlToLines(fixture('anthropic.sample.html'));
    expect(lines).toContain('Questions & answers about timing are on the status page.');
    const kept = filterLines(lines, ['gpt-4o']);
    expect(kept.some((l) => l.startsWith('gpt-4o will be retired on 2026-09-01'))).toBe(true);
    expect(kept.some((l) => l.startsWith('gpt-4o-mini'))).toBe(false);
  });

  it('decoded markup is neutralised', () => {
    for (const l of htmlToLines('<p>&lt;script&gt;x&lt;/script&gt; &amp;lt;b&amp;gt; &#60;div&#62;</p>')) expect(l).not.toMatch(/<[a-zA-Z/!]/);
  });
});

describe('unit: decideFeed decision table', () => {
  const html = '<p>gpt-4o is deprecated 2026-09-01</p>';
  const body = 'gpt-4o is deprecated 2026-09-01';
  const file = renderFeed(URL_, '2026-01-01', [body]);
  const cases: [string, Outcome, string | null, string][] = [
    ['failure, no file', { ok: false, reason: 'HTTP 503' }, null, 'failed'],
    ['failure, file', { ok: false, reason: 'timeout' }, file, 'failed'],
    ['empty body', { ok: true, html: '  ' }, file, 'failed'],
    ['zero match, file', { ok: true, html: '<p>nothing here</p>' }, file, 'no-match-skip'],
    ['zero match, no file', { ok: true, html: '<p>nothing here</p>' }, null, 'write'],
    ['same body', { ok: true, html }, file, 'unchanged'],
    ['changed body', { ok: true, html: '<p>gpt-4o is retired 2027-01-01</p>' }, file, 'write'],
    ['first fetch', { ok: true, html }, null, 'write'],
  ];
  for (const [name, outcome, existing, expected] of cases) {
    it(name, () => expect(decideFeed(outcome, MODELS, existing).decision).toBe(expected));
  }
});

describe('unit: feedBody, exitCode and provider validation', () => {
  it('feedBody ignores header and date', () => {
    expect(feedBody('# Feed: https://x.test\nFetched: 2030-05-05\n\nline one\nline two\n')).toEqual(['line one', 'line two']);
    expect(feedBody(renderFeed(URL_, '2026-01-01', []))).toEqual([]);
  });

  it('exitCode mixed lists', () => {
    expect(exitCode(['failed', 'unchanged'])).toBe(0);
    expect(exitCode(['no-match-skip', 'failed'])).toBe(1);
  });

  it('provider validation rejects path tricks and spaces', () => {
    for (const bad of ['../x', 'a b', 'A', '', 'a/b', 'a\\b', 'x.md']) expect(PROVIDER_RE.test(bad)).toBe(false);
    for (const ok of ['openai', 'google-gemini', 'a1']) expect(PROVIDER_RE.test(ok)).toBe(true);
  });
});

// Integration tests ----------------------------------------------------------------------------
describe('integration: runFetch with injected fetch in a temp dir', () => {
  const FEEDS = [
    { provider: 'openai', url: 'https://feeds.test/openai' },
    { provider: 'anthropic', url: 'https://feeds.test/anthropic' },
    { provider: 'gemini', url: 'https://feeds.test/gemini' },
  ];
  const pages: Record<string, string> = {
    'https://feeds.test/openai': fixture('openai.sample.html'),
    'https://feeds.test/anthropic': fixture('anthropic.sample.html'),
    'https://feeds.test/gemini': fixture('gemini.sample.html'),
  };
  const ok: FetchLike = async (url) => ({ ok: true, status: 200, text: async () => pages[url] ?? '' });
  let dir: string;
  const feedFile = (p: string) => join(dir, 'watch', 'notices', `feed-${p}.md`);

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'seance-feeds-'));
    mkdirSync(join(dir, 'watch'), { recursive: true });
    writeFileSync(join(dir, 'watch', 'feeds.json'), JSON.stringify(FEEDS));
    writeFileSync(join(dir, 'watch', 'models.json'), JSON.stringify(['gpt-4o', 'gpt-4o-mini', 'gpt-4.1']));
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });
  afterEach(() => {
    vi.restoreAllMocks();
    rmSync(dir, { recursive: true, force: true });
  });

  it('writes the three fixtures, then a second run on a later date writes nothing and exits 0', async () => {
    const calls: string[] = [];
    const spy: FetchLike = async (u, i) => (calls.push(u), ok(u, i));
    expect(await runFetch(dir, spy, '2026-01-01')).toBe(0);
    expect(calls).toEqual(FEEDS.map((f) => f.url)); // one attempt per feed
    const openai = readFile(feedFile('openai'), 'utf8');
    expect(openai.startsWith('# Feed: https://feeds.test/openai\nFetched: 2026-01-01\n')).toBe(true);
    expect(openai).toContain('gpt-4o-mini deprecated shutdown 2026-11-30 move to gpt-5-mini');
    expect(openai).not.toMatch(/LEAK/);
    expect(feedBody(readFile(feedFile('gemini'), 'utf8'))).toEqual([]); // zero match, no file yet: header only
    expect(readFile(feedFile('anthropic'), 'utf8')).toContain('gpt-4o will be retired on 2026-09-01');

    const old = new Date('2020-01-01T00:00:00Z');
    const before: Record<string, string> = {};
    for (const f of FEEDS) {
      utimesSync(feedFile(f.provider), old, old);
      before[f.provider] = readFile(feedFile(f.provider), 'utf8');
    }
    // gemini now has a file and zero matches (skip); openai and anthropic are unchanged.
    expect(await runFetch(dir, ok, '2026-02-02')).toBe(0);
    for (const f of FEEDS) {
      expect(statSync(feedFile(f.provider)).mtimeMs).toBe(old.getTime());
      expect(readFile(feedFile(f.provider), 'utf8')).toBe(before[f.provider]);
    }
  });

  it('all feeds time out or answer 503: exit 1, existing files intact', async () => {
    mkdirSync(join(dir, 'watch', 'notices'), { recursive: true });
    const keep = renderFeed('https://feeds.test/openai', '2026-01-01', ['gpt-4o is deprecated 2026-09-01']);
    writeFileSync(feedFile('openai'), keep);
    let calls = 0;
    const flaky: FetchLike = (u, init) => {
      calls++;
      if (u.endsWith('/openai')) return new Promise((_, rej) => init.signal.addEventListener('abort', () => rej(new Error('aborted'))));
      if (u.endsWith('/anthropic')) return Promise.resolve({ ok: false, status: 503, text: async () => 'down' });
      return Promise.reject(new Error('network down'));
    };
    expect(await runFetch(dir, flaky, '2026-03-03', 20)).toBe(1);
    expect(calls).toBe(3);
    expect(readFile(feedFile('openai'), 'utf8')).toBe(keep);
    expect(existsSync(feedFile('anthropic'))).toBe(false);
    expect(existsSync(feedFile('gemini'))).toBe(false);
  });

  it('empty 200 page counts as failed and leaves the file', async () => {
    mkdirSync(join(dir, 'watch', 'notices'), { recursive: true });
    const keep = renderFeed('https://feeds.test/openai', '2026-01-01', ['gpt-4o is deprecated 2026-09-01']);
    writeFileSync(feedFile('openai'), keep);
    writeFileSync(join(dir, 'watch', 'feeds.json'), JSON.stringify([FEEDS[0]]));
    expect(await runFetch(dir, async () => ({ ok: true, status: 200, text: async () => '' }), '2026-03-03')).toBe(1);
    expect(readFile(feedFile('openai'), 'utf8')).toBe(keep);
  });

  it('one zero-match feed with an existing file stays untouched and the exit is 0', async () => {
    mkdirSync(join(dir, 'watch', 'notices'), { recursive: true });
    const keep = renderFeed('https://feeds.test/gemini', '2026-01-01', ['gpt-4.1 is deprecated 2026-05-05']);
    writeFileSync(feedFile('gemini'), keep);
    const old = new Date('2020-01-01T00:00:00Z');
    utimesSync(feedFile('gemini'), old, old);
    expect(await runFetch(dir, ok, '2026-04-04')).toBe(0);
    expect(readFile(feedFile('gemini'), 'utf8')).toBe(keep);
    expect(statSync(feedFile('gemini')).mtimeMs).toBe(old.getTime());
    expect(existsSync(feedFile('openai'))).toBe(true);
  });

  it('missing feeds.json exits 1; an invalid provider is skipped and nothing is written outside notices', async () => {
    rmSync(join(dir, 'watch', 'feeds.json'));
    expect(await runFetch(dir, ok, '2026-01-01')).toBe(1);
    writeFileSync(join(dir, 'watch', 'feeds.json'), JSON.stringify([{ provider: '../x', url: 'https://feeds.test/openai' }]));
    expect(await runFetch(dir, ok, '2026-01-01')).toBe(1);
    expect(existsSync(join(dir, 'watch', 'notices'))).toBe(false);
    expect(existsSync(join(dir, 'x.md'))).toBe(false);
  });
});
