import { useState } from 'react';
import { buildMask, driftReport, pickProbes, PROBES, type DriftReport, type Mask } from '../core/mask';
import type { Persona } from '../core/persona';

const HOSTS = ['gpt-4.1-mini', 'gpt-4.1', 'gpt-4o-mini'];

async function replay(system: string, host: string, messages: string[]): Promise<(string | null)[]> {
  try {
    const r = await fetch('/api/port', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ system, host, messages }) });
    if (!r.ok) return messages.map(() => null);
    return ((await r.json()).replies as (string | null)[]) ?? messages.map(() => null);
  } catch {
    return messages.map(() => null);
  }
}

const VERDICT_TEXT: Record<DriftReport['verdict'], string> = {
  stable: 'Stable: it still answers like its mask (within its own normal variation).',
  watch: 'Watch: a little further from its mask than its normal variation. Check again soon.',
  drifted: 'Drifted: the model answers clearly differently from its mask. The provider may have changed it.',
  unchecked: 'Not checked: too few probes got a reply, so this run proves nothing either way.',
};

/** Spec death-mask-and-drift, task 3: take a mask of a living model, or check a saved one for drift. */
export function MaskScreen({ persona, system, messages }: { persona: Persona; system: string; messages: string[] }) {
  const [host, setHost] = useState(HOSTS[0]);
  const [busy, setBusy] = useState<'' | 'mask' | 'check'>('');
  const [mask, setMask] = useState<Mask | null>(null);
  const [report, setReport] = useState<{ mask: Mask; r: DriftReport } | null>(null);
  const [error, setError] = useState('');

  async function takeMask() {
    setBusy('mask');
    setError('');
    const probes = pickProbes(messages, PROBES, 7);
    // two replays: the second measures how much this model varies on its own (the noise floor)
    const [first, second] = await Promise.all([replay(system, host, probes), replay(system, host, probes)]);
    const m = buildMask(host, system, probes, first, second, persona.rules);
    if ('error' in m) setError(m.error);
    else {
      setMask(m);
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([JSON.stringify(m, null, 1)], { type: 'application/json' }));
      a.download = `death-mask-${m.model}-${m.capturedAt.slice(0, 10)}.json`;
      a.click();
    }
    setBusy('');
  }

  async function checkMask(file: File) {
    setBusy('check');
    setError('');
    try {
      const m = JSON.parse(await file.text()) as Mask;
      if (m.version !== 1 || !Array.isArray(m.probes) || !Array.isArray(m.replies)) throw new Error('not a death mask');
      const replies = await replay(m.system, m.model, m.probes);
      setReport({ mask: m, r: driftReport(m, replies, persona.rules) });
    } catch (e) {
      setError(`That file is not a death mask this app can read (${(e as Error).message}).`);
    }
    setBusy('');
  }

  return (
    <section className="card">
      <h2>10. Death mask and drift watch</h2>
      <p className="muted">
        Capture how a model answers while it is still alive: {PROBES} fixed probes, its replies, and how much it varies on its own. Keep the file. Later, check
        it again to see whether the provider has quietly changed the model.
      </p>
      <p>
        <label>
          Model{' '}
          <select value={host} onChange={(e) => setHost(e.target.value)}>
            {HOSTS.map((h) => (
              <option key={h}>{h}</option>
            ))}
          </select>
        </label>{' '}
        <button className="primary" onClick={() => void takeMask()} disabled={!!busy || !messages.length}>
          {busy === 'mask' ? 'Taking the mask...' : 'Take death mask'}
        </button>{' '}
        <label className="button">
          {busy === 'check' ? 'Checking...' : 'Check a saved mask'}
          <input type="file" accept="application/json,.json" hidden disabled={!!busy} onChange={(e) => e.target.files?.[0] && void checkMask(e.target.files[0])} />
        </label>
      </p>
      {error && <p className="error">{error}</p>}
      {mask && (
        <p>
          Mask saved for <b>{mask.model}</b> on {mask.capturedAt.slice(0, 10)}: {mask.probes.length} probes, natural variation {mask.noise}/100.
        </p>
      )}
      {report && (
        <div>
          <p>
            <b>Drift {report.r.drift}/100</b> for {report.mask.model} since {report.mask.capturedAt.slice(0, 10)} (its own variation: {report.r.noise}; style{' '}
            {report.r.styleDrift}, rules {report.r.ruleDrift}; {Math.round(report.r.answered * 100)}% of probes answered).
          </p>
          <p>{VERDICT_TEXT[report.r.verdict]}</p>
          {report.r.changed.length > 0 && (
            <table className="fid">
              <thead>
                <tr><th>Rule</th><th>In the mask</th><th>Now</th></tr>
              </thead>
              <tbody>
                {report.r.changed.slice(0, 5).map((c) => (
                  <tr key={c.id}>
                    <td>{c.ears}</td>
                    <td>{Math.round(c.before * 100)}%</td>
                    <td>{Math.round(c.after * 100)}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}
    </section>
  );
}
