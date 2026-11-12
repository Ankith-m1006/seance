import { useMemo, useState } from 'react';
import { extractPersona, toSteering, toSystemPrompt } from '../core/persona';
import type { Exchange } from '../core/types';

function download(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/markdown' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}

/** Spec persona-extraction, task 5: the measured voice, its rules, and the exports. */
export function PersonaScreen({ model, exchanges }: { model: string; exchanges: Exchange[] }) {
  const persona = useMemo(() => extractPersona(model, exchanges.map((e) => e.reply)), [model, exchanges]);
  const [copied, setCopied] = useState(false);
  const f = persona.fingerprint;
  const pct = (x: number) => `${Math.round(x * 100)}%`;
  return (
    <section className="card">
      <h2>4. The voice of {model}</h2>
      <p className="muted">Measured from {f.replies} real replies. Nothing here is a guess: every number comes from the text.</p>
      <div className="chips">
        <span className="chip">~{f.medianWords} words (90% under {f.p90Words})</span>
        <span className="chip">{pct(f.questionEnding)} end with a question</span>
        <span className="chip">{pct(f.listUse)} use lists</span>
        <span className="chip">{pct(f.headingUse)} use headings</span>
        <span className="chip">{f.emojiPerReply.toFixed(2)} emoji / reply</span>
        <span className="chip">{f.exclamationsPerReply.toFixed(2)} "!" / reply</span>
        {f.openers[0] && <span className="chip">opens with "{f.openers[0].text}" {pct(f.openers[0].share)}</span>}
      </div>
      <h2>5. The persona, as a spec</h2>
      {persona.rules.length === 0 ? (
        <p className="warn">No habit is strong enough yet (each rule must hold for 70% of replies). Add more conversations.</p>
      ) : (
        <ul className="rules">
          {persona.rules.map((r) => (
            <li key={r.id}>
              <code>{r.ears}</code>
              <span className="muted"> · holds for {pct(r.observed)} of the original replies</span>
            </li>
          ))}
        </ul>
      )}
      <button className="primary" onClick={() => download(`voice-of-${model.replace(/[^\w.-]/g, '_')}.md`, toSteering(persona))}>
        Export as Kiro steering file
      </button>
      <button
        onClick={() => {
          void navigator.clipboard.writeText(toSystemPrompt(persona)).then(() => setCopied(true));
        }}
      >
        {copied ? 'Copied!' : 'Copy as system prompt'}
      </button>
    </section>
  );
}
