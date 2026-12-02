// Spec notice-feeds, task 2: Property 2 (Preservation). Passes on the code before the fix and must keep passing after it.
// Validates: Requirements 3.1, 3.2, 3.3, 3.4
import fc from 'fast-check';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { findDeprecations } from '../src/core/mask';

// ---- Frozen copy of findDeprecations as it was before the fix (src/core/mask.ts, requirement 4). Do not edit. ----
const RETIRE = /deprecat|retir|sunset|shut\s*down|end[\s-]of[\s-]life/i;
const ISO = /\b(\d{4}-\d{2}-\d{2})\b/;
const LONG = /\b((?:January|February|March|April|May|June|July|August|September|October|November|December)\s+\d{1,2},\s+\d{4})\b/;
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const REPLACEMENT = /\b(?:move|moving|migrate|migrating|switch|switching|upgrade|upgrading)\s+to\b|\breplac(?:ed|ing)?\s+(?:by|with)\b|\bin\s+favou?r\s+of\b|\binstead\b/i;
interface FrozenDeprecation {
  model: string;
  date?: string;
  line: string;
}
function frozenFindDeprecations(text: string, models: string[]): FrozenDeprecation[] {
  const out: FrozenDeprecation[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    const cut = line.search(REPLACEMENT);
    const subject = cut >= 0 ? line.slice(0, cut) : line;
    if (!line || !RETIRE.test(subject)) continue;
    for (const model of models) {
      const re = new RegExp(`(?<![\\w.-])${escape(model)}(?![\\w-]|\\.\\w)`, 'i');
      if (!re.test(subject)) continue;
      const date = line.match(ISO)?.[1] ?? line.match(LONG)?.[1];
      out.push(date ? { model, date, line } : { model, line });
    }
  }
  return out;
}

const MODEL_POOL = ['gpt-4o', 'gpt-4o-mini', 'gpt-4.1', 'gpt-4.1-mini', 'claude-3-opus', 'gemini-1.5-pro', 'o3'];
const models = fc.array(fc.constantFrom(...MODEL_POOL, 'a.b+c'), { maxLength: 4 });
const fragment = fc.oneof(
  fc.constantFrom(...MODEL_POOL),
  fc.constantFrom('deprecated', 'retires', 'Sunset', 'shut down', 'end of life', 'end-of-life', 'available', 'launched'),
  fc.constantFrom('move to', 'migrate to', 'replaced by', 'in favor of', 'instead', 'switching to'),
  fc.constantFrom('2026-11-30', 'November 30, 2026', 'on', 'the', '-', '.', 'mini'),
  fc.string({ maxLength: 12 }),
);
const line = fc.array(fragment, { maxLength: 10 }).map((p) => p.join(' '));
const text = fc.array(line, { maxLength: 6 }).chain((ls) => fc.constantFrom('\n', '\r\n').map((nl) => ls.join(nl)));

// Inputs touched by the two approved changes (design.md, "Follow-up: findDeprecations fixes"; requirement 3.4 exceptions 2.10, 2.11 and 2.12).
// Conservative: a pair is excluded if ANY line in the text could be affected.
const VARIANT_AFTER = (model: string) => new RegExp(`${escape(model)}\\s+(?:mini|nano|pro|turbo|max|lite|plus)\\b`, 'i');
const EMBEDDED_ISO = /(?<=[\w-])\d{4}-\d{2}-\d{2}|\d{4}-\d{2}-\d{2}(?=[\w-])/; // (b) ISO date inside a model ID
const SHORT_MONTH = /\b(?:Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sept?|Oct|Nov|Dec)\.?\s+\d{1,2},\s+\d{4}/i; // (b) short-month date
const SNAPSHOT_AFTER = (model: string) => new RegExp(`${escape(model)}-\\d{4}-\\d{2}-\\d{2}`, 'i'); // (c) 2.12: watched model followed by -YYYY-MM-DD
const touchedByApprovedChanges = (t: string, m: string[]) =>
  m.some((model) => VARIANT_AFTER(model).test(t) || SNAPSHOT_AFTER(model).test(t)) || EMBEDDED_ISO.test(t) || SHORT_MONTH.test(t);
const outsideApprovedChanges = fc.tuple(text, models).filter(([t, m]) => !touchedByApprovedChanges(t, m));

describe('Property 2: findDeprecations is unchanged (Requirement 3.4)', () => {
  it('equals the frozen original for arbitrary text and model lists outside the approved changes (2.10, 2.11)', () => {
    fc.assert(
      fc.property(outsideApprovedChanges, ([t, m]) => {
        expect(findDeprecations(t, m)).toEqual(frozenFindDeprecations(t, m));
      }),
      { numRuns: 300 },
    );
  });

  it('the filter keeps most generated inputs, so the property stays meaningful', () => {
    const samples = fc.sample(fc.tuple(text, models), { numRuns: 1000, seed: 42 });
    const kept = samples.filter(([t, m]) => !touchedByApprovedChanges(t, m));
    const withMatches = kept.filter(([t, m]) => frozenFindDeprecations(t, m).length > 0);
    expect(kept.length).toBeGreaterThan(700);
    expect(withMatches.length).toBeGreaterThan(30);
  });

  it('keeps the observed examples: prefix models, replacement cut, dates', () => {
    const t = [
      'gpt-4o-mini is deprecated, shutdown 2026-11-30',
      'gpt-4o is retiring on November 30, 2026, move to gpt-4.1',
      'Move to gpt-4o instead, gpt-4.1 is deprecated',
      'nothing to see',
    ].join('\n');
    expect(findDeprecations(t, ['gpt-4o'])).toEqual([{ model: 'gpt-4o', date: 'November 30, 2026', line: t.split('\n')[1] }]);
    expect(findDeprecations(t, ['gpt-4o-mini'])).toEqual([{ model: 'gpt-4o-mini', date: '2026-11-30', line: t.split('\n')[0] }]);
    expect(findDeprecations(t, [])).toEqual([]);
    for (const m of [['gpt-4o'], ['gpt-4o-mini', 'gpt-4.1']]) expect(findDeprecations(t, m)).toEqual(frozenFindDeprecations(t, m));
  });
});

// ---- Command line behaviour: run scripts/watch.ts in a throw-away working directory, so nothing lands in watch/notices ----
const VITE_NODE = resolve('node_modules/vite-node/vite-node.mjs');
const WATCH_TS = resolve('scripts/watch.ts');
const temps: string[] = [];
afterEach(() => {
  while (temps.length) rmSync(temps.pop()!, { recursive: true, force: true });
});
const tempRoot = () => {
  const d = mkdtempSync(join(tmpdir(), 'seance-preserve-'));
  temps.push(d);
  return d;
};
const watchCli = (cwd: string, ...args: string[]) =>
  spawnSync(process.execPath, [VITE_NODE, WATCH_TS, ...args], { cwd, encoding: 'utf8', timeout: 60000, env: { ...process.env, OPENAI_API_KEY: '' } });

describe('Property 2: command line is unchanged (Requirements 3.1-3.3)', () => {
  it('an unknown command prints the usage text and exits 2', () => {
    for (const cmd of ['bogus', 'Deprecations', '--help']) {
      const r = watchCli(tempRoot(), cmd);
      expect(r.status).toBe(2);
      expect(r.stderr).toContain('Usage: npm run watch --');
      for (const known of ['deprecations', 'mask <model>', 'drift']) expect(r.stderr).toContain(known);
    }
  }, 120000);

  it('no command and `mask` without a model also exit 2 with usage', () => {
    for (const args of [[], ['mask']]) {
      const r = watchCli(tempRoot(), ...args);
      expect(r.status).toBe(2);
      expect(r.stderr).toContain('Usage:');
    }
  }, 120000);

  it('`drift` with no masks reports it and exits 0', () => {
    const r = watchCli(tempRoot(), 'drift');
    expect(r.status).toBe(0);
    expect(r.stdout).toContain('No masks to check.');
  }, 60000);

  it('a hand-saved notice is still found by `deprecations` (temp dir, nothing left in watch/notices)', () => {
    const before = existsSync(resolve('watch/notices/preservation-hand-saved.md'));
    const cwd = tempRoot();
    mkdirSync(join(cwd, 'watch', 'notices'), { recursive: true });
    writeFileSync(join(cwd, 'watch', 'models.json'), JSON.stringify(['gpt-4o-mini']));
    const notice = 'gpt-4o-mini is deprecated, shutdown 2026-11-30, move to gpt-5-mini';
    writeFileSync(join(cwd, 'watch', 'notices', 'hand-saved.md'), `# Notice\n\n${notice}\nUnrelated line about gpt-4o.\n`);

    const first = watchCli(cwd, 'deprecations');
    expect(first.status).toBe(0);
    expect(first.stdout).toContain(`NEW: gpt-4o-mini retires on 2026-11-30  [hand-saved.md] ${notice}`);
    expect(first.stdout).toContain('Models to mask now: gpt-4o-mini');

    // the notice is recorded as seen, so a second run reports nothing new
    expect(JSON.parse(readFileSync(join(cwd, 'watch', 'deprecations.json'), 'utf8'))).toHaveLength(1);
    const second = watchCli(cwd, 'deprecations');
    expect(second.status).toBe(0);
    expect(second.stdout).toContain('No new retirement notices for watched models.');
    expect(second.stdout).toContain('Models to mask now: none');

    expect(before).toBe(false);
    expect(existsSync(resolve('watch/notices/preservation-hand-saved.md'))).toBe(false);
  }, 120000);
});
