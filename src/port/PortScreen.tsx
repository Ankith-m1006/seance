import { useState } from 'react';
import { compareFidelity, fallingShort, tunedPrompt, type RuleFidelity } from '../core/fidelity';
import { toSystemPrompt, type Persona } from '../core/persona';
import type { Exchange } from '../core/types';
import { LiveNote } from '../LiveNote';

const MAX_MESSAGES = 20;
const MAX_ROUNDS = 2;

interface Round {
  score: number;
  perRule: RuleFidelity[];
  system: string;
  replies: string[];
}

/** Spec port-and-tune, task 4: replay on a living model, measure, tune up to 2 rounds, keep the best. */
export function PortScreen({ persona, exchanges, onPorted }: { persona: Persona; exchanges: Exchange[]; onPorted?: (system: string, messages: string[], originals: string[], replies: string[]) => void }) {
  const [host, setHost] = useState('gpt-4.1-mini');
  const [rounds, setRounds] = useState<Round[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);

  async function replay(system: string, msgs: Exchange[]): Promise<string[]> {
    const r = await fetch('/api/port', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ system, host, messages: msgs.map((e) => e.context) }) });
    if (!r.ok) throw new Error(String(r.status));
    return ((await r.json()).replies as (string | null)[]).map((x) => x ?? '');
  }

  async function run() {
    setBusy(true);
    setError('');
    setRounds([]);
    const msgs = exchanges.filter((e) => e.context.trim()).slice(0, MAX_MESSAGES);
    const original = msgs.map((e) => e.reply);
    let system = toSystemPrompt(persona);
    const done: Round[] = [];
    try {
      for (let i = 0; i <= MAX_ROUNDS; i++) {
        const ported = await replay(system, msgs);
        const f = compareFidelity(persona.rules, original, ported);
        done.push({ score: f.score, perRule: f.perRule, system, replies: ported });
        setRounds([...done]);
        const short = fallingShort(f.perRule);
        if (!short.length) break;
        system = tunedPrompt(persona, short, original);
      }
    } catch {
      setError('The living model did not answer. Try again in a minute.');
    }
    const top = done.reduce<Round | null>((b, r) => (!b || r.score > b.score ? r : b), null);
    if (top) onPorted?.(top.system, msgs.map((e) => e.context), original, top.replies);
    setBusy(false);
  }

  const best = rounds.reduce<Round | null>((b, r) => (!b || r.score > b.score ? r : b), null);
  const pct = (x: number) => `${Math.round(x * 100)}%`;
  return (
    <section className="card">
      <h2>6. Bring it back on a living model</h2>
      <p className="muted">Séance replays up to {MAX_MESSAGES} of your (cleaned) messages on a model that is still available, with the persona as its instructions, then measures every rule again.</p>
      <label>
        Living model{' '}
        <select value={host} onChange={(e) => setHost(e.target.value)} disabled={busy}>
          <option value="gpt-4.1-mini">gpt-4.1-mini</option>
          <option value="gpt-4o-mini">gpt-4o-mini</option>
          <option value="gpt-4.1">gpt-4.1</option>
        </select>
      </label>{' '}
      <button className="primary" onClick={() => void run()} disabled={busy || persona.rules.length === 0}>
        {busy ? 'Holding the séance...' : 'Start the séance'}
      </button>
      {error && <LiveNote step="port" />}
      {rounds.length > 0 && (
        <>
          <p>
            Fidelity by round: {rounds.map((r, i) => <b key={i}>{i === 0 ? '' : ' → '}{r.score}</b>)} / 100
          </p>
          {best && (
            <table className="fid">
              <thead>
                <tr><th>Rule</th><th>Original</th><th>Revived</th></tr>
              </thead>
              <tbody>
                {best.perRule.map((r) => (
                  <tr key={r.id} className={r.ported < r.original - 0.1 ? 'short' : ''}>
                    <td>{r.ears}</td>
                    <td>{pct(r.original)}</td>
                    <td>{pct(r.ported)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {best && !busy && (
            <button onClick={() => void navigator.clipboard.writeText(best.system).then(() => setCopied(true))}>{copied ? 'Copied!' : 'Copy the best instructions'}</button>
          )}
        </>
      )}
    </section>
  );
}
