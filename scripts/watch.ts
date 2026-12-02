// Spec death-mask-and-drift: the command-line side, used by the Kiro hooks and the drift-watch steering file.
//   npm run watch -- deprecations          scan watch/notices/*.md for retirements of models in watch/models.json
//   npm run watch -- mask <model>          take a death mask of <model> (instructions + probes from the newest mask)
//   npm run watch -- drift                 re-check every mask in masks/ and write masks/drift-report.md
// Needs OPENAI_API_KEY in the environment for mask and drift. Never prints the key.
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { runFetch, type FetchLike } from './fetch-feeds';
import { describeApiError, tallyFailures } from '../src/core/apierror';
import { buildMask, driftReport, findDeprecations, type Mask } from '../src/core/mask';

const ROOT = process.cwd();
// A local .env (gitignored) may hold OPENAI_API_KEY so the Kiro hook can run this without a shell export. Never printed.
if (!process.env.OPENAI_API_KEY && existsSync(join(ROOT, '.env'))) {
  const line = readFileSync(join(ROOT, '.env'), 'utf8').split(/\r?\n/).find((l) => l.startsWith('OPENAI_API_KEY='));
  if (line) process.env.OPENAI_API_KEY = line.slice('OPENAI_API_KEY='.length).trim();
}
const WATCH = join(ROOT, 'watch');
const MASKS = join(ROOT, 'masks');
const readJson = <T>(p: string, fallback: T): T => (existsSync(p) ? (JSON.parse(readFileSync(p, 'utf8')) as T) : fallback);

// Run-level record of failed API calls (descriptions only, never the key or headers).
const failures: string[] = [];
function printFailures(): void {
  for (const line of tallyFailures(failures.splice(0))) console.error(`API failure: ${line}`);
}

async function replyOnce(model: string, system: string, message: string): Promise<string | null> {
  const key = process.env.OPENAI_API_KEY;
  if (!key) throw new Error('OPENAI_API_KEY is not set');
  const ac = new AbortController();
  const t = setTimeout(() => ac.abort(), 25000);
  try {
    const r = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      signal: ac.signal,
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ model, temperature: 0.7, max_tokens: 400, messages: [{ role: 'system', content: system }, { role: 'user', content: message }] }),
    });
    if (!r.ok) {
      const body = await r.text().catch(() => '');
      failures.push(describeApiError({ status: r.status, body }, key));
      return null;
    }
    return ((await r.json()) as { choices?: { message?: { content?: string } }[] }).choices?.[0]?.message?.content ?? null;
  } catch (e) {
    const reason = ac.signal.aborted ? 'timeout after 25s' : `network error: ${e instanceof Error ? e.message : 'unknown'}`;
    failures.push(describeApiError({ reason }, key));
    return null;
  } finally {
    clearTimeout(t);
  }
}

async function replay(model: string, system: string, probes: string[]): Promise<(string | null)[]> {
  const out: (string | null)[] = new Array(probes.length).fill(null);
  let next = 0;
  await Promise.all(
    Array.from({ length: 4 }, async () => {
      while (next < probes.length) {
        const i = next++;
        out[i] = await replyOnce(model, system, probes[i]);
      }
    }),
  );
  return out;
}

function maskFiles(): string[] {
  if (!existsSync(MASKS)) return [];
  return readdirSync(MASKS)
    .filter((f) => f.startsWith('death-mask-') && f.endsWith('.json'))
    .map((f) => join(MASKS, f))
    .sort();
}

function deprecations(): number {
  const models = readJson<string[]>(join(WATCH, 'models.json'), []);
  const dir = join(WATCH, 'notices');
  const notices = existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith('.md')) : [];
  const seenPath = join(WATCH, 'deprecations.json');
  const seen = readJson<{ model: string; date?: string; line: string; notice: string }[]>(seenPath, []);
  const found = notices.flatMap((n) => findDeprecations(readFileSync(join(dir, n), 'utf8'), models).map((d) => ({ ...d, notice: n })));
  const isNew = found.filter((d) => !seen.some((s) => s.model === d.model && s.line === d.line));
  writeFileSync(seenPath, `${JSON.stringify([...seen, ...isNew], null, 1)}\n`);
  if (!isNew.length) console.log('No new retirement notices for watched models.');
  for (const d of isNew) console.log(`NEW: ${d.model} retires${d.date ? ` on ${d.date}` : ' (no date given)'}  [${d.notice}] ${d.line}`);
  console.log(`Models to mask now: ${[...new Set(isNew.map((d) => d.model))].join(' ') || 'none'}`);
  return 0;
}

async function mask(model: string): Promise<number> {
  const base = maskFiles().at(-1);
  if (!base) {
    console.error('No mask in masks/ to take the instructions and probes from. Take the first one in the app (step 10).');
    return 1;
  }
  const from = readJson<Mask>(base, null as unknown as Mask);
  const [first, second] = await Promise.all([replay(model, from.system, from.probes), replay(model, from.system, from.probes)]);
  printFailures();
  const m = buildMask(model, from.system, from.probes, first, second, from.rules ?? []);
  if ('error' in m) {
    console.error(m.error);
    return 1;
  }
  mkdirSync(MASKS, { recursive: true });
  const out = join(MASKS, `death-mask-${model}-${m.capturedAt.slice(0, 10)}.json`);
  writeFileSync(out, `${JSON.stringify(m, null, 1)}\n`);
  console.log(`Saved ${out}: ${m.probes.length} probes, natural variation ${m.noise}/100.`);
  return 0;
}

async function drift(): Promise<number> {
  const files = maskFiles();
  if (!files.length) {
    console.log('No masks to check.');
    return 0;
  }
  const rows: string[] = [];
  let drifted = 0;
  for (const f of files) {
    const m = readJson<Mask>(f, null as unknown as Mask);
    const replies = await replay(m.model, m.system, m.probes);
    printFailures();
    const r = driftReport(m, replies);
    if (r.verdict === 'drifted') drifted++;
    const top = r.changed[0] ? `${r.changed[0].ears} (${Math.round(r.changed[0].before * 100)}% -> ${Math.round(r.changed[0].after * 100)}%)` : '-';
    rows.push(`| ${m.model} | ${m.capturedAt.slice(0, 10)} | ${r.drift} | ${r.noise} | ${r.verdict} | ${top} |`);
    console.log(`${m.model}: drift ${r.drift} (noise ${r.noise}) -> ${r.verdict}`);
  }
  const report = [
    `# Drift report, ${new Date().toISOString().slice(0, 10)}`,
    '',
    'Each saved death mask replayed on its model. "stable" = within its own natural variation; "drifted" = above 20 and above twice that variation.',
    '',
    '| Model | Mask taken | Drift | Natural variation | Verdict | Biggest rule change |',
    '|---|---|---|---|---|---|',
    ...rows,
    '',
  ].join('\n');
  writeFileSync(join(MASKS, 'drift-report.md'), report);
  console.log(`Wrote masks/drift-report.md (${drifted} drifted).`);
  return 0;
}

// SEANCE_FEEDS_PROBE: tests set it so `fetch` never touches the network (every download fails, nothing is written).
const feedFetch: FetchLike = process.env.SEANCE_FEEDS_PROBE ? () => Promise.reject(new Error('network disabled by SEANCE_FEEDS_PROBE')) : (url, init) => fetch(url, init);

const [cmd, arg] = process.argv.slice(2);
const run =
  cmd === 'deprecations'
    ? Promise.resolve(deprecations())
    : cmd === 'mask' && arg
      ? mask(arg)
      : cmd === 'drift'
        ? drift()
        : cmd === 'fetch'
          ? runFetch(ROOT, feedFetch)
          : null;
if (!run) {
  console.error('Usage: npm run watch -- deprecations | mask <model> | drift | fetch');
  process.exit(2);
}
void run.then((code) => process.exit(code));
