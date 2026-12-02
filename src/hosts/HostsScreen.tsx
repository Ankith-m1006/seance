import { useState } from 'react';
import { LiveNote } from '../LiveNote';
import { compareFidelity } from '../core/fidelity';
import { bestValue, combinedFidelity, costPer1k, estTokens, PRICES, PRICES_CHECKED, rankHosts, saving, type HostResult } from '../core/hosts';
import type { Persona } from '../core/persona';
import { styleMatch } from '../core/proof';

const CANDIDATES = ['gpt-4.1', 'gpt-4.1-mini', 'gpt-4o-mini'];
const ORIGINAL = 'gpt-4o';

/** Spec best-host, task 3: the same revived instructions on every host, fidelity + cost, one recommendation. */
export function HostsScreen({ persona, system, messages, originals }: { persona: Persona; system: string; messages: string[]; originals: string[] }) {
  const [results, setResults] = useState<HostResult[]>([]);
  const [busy, setBusy] = useState(false);

  async function compare() {
    setBusy(true);
    const out: HostResult[] = [];
    for (const host of CANDIDATES) {
      try {
        const r = await fetch('/api/port', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ system, host, messages }) });
        const replies = ((await r.json()).replies as (string | null)[]) ?? [];
        const ok = replies.map((x) => x ?? '').filter(Boolean);
        if (!r.ok || !ok.length) {
          out.push({ host, fidelity: 0, cost: NaN, failed: true });
          continue;
        }
        const rules = compareFidelity(persona.rules, originals, replies.map((x) => x ?? '')).score;
        const avgIn = messages.reduce((s, m) => s + estTokens(system + m), 0) / messages.length;
        const avgOut = ok.reduce((s, x) => s + estTokens(x), 0) / ok.length;
        out.push({ host, fidelity: combinedFidelity(rules, styleMatch(originals, ok)), cost: costPer1k(host, avgIn, avgOut) });
      } catch {
        out.push({ host, fidelity: 0, cost: NaN, failed: true });
      }
      setResults([...out]);
    }
    setBusy(false);
  }

  const ranked = rankHosts(results);
  const best = bestValue(ranked);
  const avgIn = messages.length ? messages.reduce((s, m) => s + estTokens(system + m), 0) / messages.length : 0;
  const avgOrigOut = originals.length ? originals.reduce((s, x) => s + estTokens(x), 0) / originals.length : 0;
  const origCost = costPer1k(ORIGINAL, avgIn, avgOrigOut);
  const usd = (x: number) => `$${x.toFixed(x < 1 ? 3 : 2)}`;
  return (
    <section className="card">
      <h2>9. Where should the voice live?</h2>
      <p className="muted">The same revived instructions on each living model: fidelity (rules + style) and the cost of 1,000 replies. Prices: {PRICES_CHECKED}.</p>
      <button className="primary" onClick={() => void compare()} disabled={busy}>{busy ? 'Trying each model...' : 'Compare living models'}</button>
      {!busy && results.length > 0 && results.every((r) => r.failed) && <LiveNote step="hosts" />}
      {best && (
        <p>
          <b>Best value: {PRICES[best.host]?.label ?? best.host}</b>, fidelity {best.fidelity}/100, {usd(best.cost)} per 1,000 replies,{' '}
          {saving(best.cost, origCost)}% cheaper than {PRICES[ORIGINAL].label} at {usd(origCost)}.
        </p>
      )}
      {results.length > 0 && (
        <table className="fid">
          <thead>
            <tr><th>Model</th><th>Fidelity</th><th>Per 1,000 replies</th><th>Saving</th></tr>
          </thead>
          <tbody>
            {[...ranked, ...results.filter((r) => r.failed)].map((r) => (
              <tr key={r.host} className={r.failed ? 'short' : ''}>
                <td>{PRICES[r.host]?.label ?? r.host}{best?.host === r.host ? ' (best value)' : ''}</td>
                <td>{r.failed ? 'failed' : r.fidelity}</td>
                <td>{r.failed ? '-' : usd(r.cost)}</td>
                <td>{r.failed ? '-' : `${saving(r.cost, origCost)}%`}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}
