import { useMemo, useState } from 'react';
import { LiveNote } from '../LiveNote';
import { makeBlindPairs, scoreGuesses, styleMatch, type GuessScore } from '../core/proof';

/** Spec fidelity-proof, task 4: the blind séance (person and AI judge), style match, and an honest report. */
export function ProofScreen({ messages, originals, revived, voice }: { messages: string[]; originals: string[]; revived: string[]; voice: string }) {
  const [seed] = useState(() => Math.floor(Math.random() * 2 ** 31));
  const pairs = useMemo(() => makeBlindPairs(messages, originals, revived, seed).filter((p) => p.a && p.b).slice(0, 10), [messages, originals, revived, seed]);
  const [i, setI] = useState(0);
  const [guesses, setGuesses] = useState<('a' | 'b')[]>([]);
  const [judge, setJudge] = useState<GuessScore | null>(null);
  const [judging, setJudging] = useState(false);
  const [judgeFailed, setJudgeFailed] = useState(false);
  const style = useMemo(() => styleMatch(originals, revived), [originals, revived]);
  const person = guesses.length === pairs.length && pairs.length ? scoreGuesses(pairs, guesses) : null;

  async function runJudge() {
    setJudgeFailed(false);
    setJudging(true);
    try {
      const r = await fetch('/api/judge', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ voice, pairs: pairs.map(({ message, a, b }) => ({ message, a, b })) }) });
      if (r.ok) setJudge(scoreGuesses(pairs, (await r.json()).guesses));
      else setJudgeFailed(true);
    } catch {
      setJudgeFailed(true);
    } finally {
      setJudging(false);
    }
  }

  const verdict = (s: GuessScore, who: string) =>
    `${who} picked the original ${s.correct} of ${s.n} times. Guessing alone does this well ${Math.round(s.pChance * 100)}% of the time, so ${s.indistinguishable ? 'the two voices could NOT be told apart' : 'the original could still be told apart'}.`;

  const p = pairs[i];
  return (
    <section className="card">
      <h2>7. The blind séance</h2>
      <p className="muted">Two replies to the same message. One is the original model, one is the revived voice. Which is the original?</p>
      {!person && p && (
        <div className="blind">
          <div className="ctx">{p.message || '(no user message)'}</div>
          <div className="pair">
            {(['a', 'b'] as const).map((k) => (
              <button key={k} className="reply choice" onClick={() => { setGuesses([...guesses, k]); setI(i + 1); }}>
                <b>{k.toUpperCase()}</b> {p[k]}
              </button>
            ))}
          </div>
          <p className="muted">Pair {i + 1} of {pairs.length}</p>
        </div>
      )}
      <h2>8. Proof report</h2>
      <ul className="rules">
        <li>{person ? verdict(person, 'You') : 'Blind test (you): finish the pairs above.'}</li>
        <li>
          {judge ? verdict(judge, 'The AI judge') : 'Blind test (AI judge): not run yet. '}
          {!judge && <button onClick={() => void runJudge()} disabled={judging || !pairs.length}>{judging ? 'Judging...' : 'Ask the AI judge'}</button>}
          {judgeFailed && <LiveNote step="proof" />}
        </li>
        <li>Style match: <b>{style}</b> / 100 (sentence length, questions, lists, emoji, punctuation and person, over {originals.length} replies).</li>
      </ul>
      <p className="muted">Séance never calls a copy perfect: these numbers are measured on {pairs.length} blind pairs and {originals.length} replies.</p>
    </section>
  );
}
