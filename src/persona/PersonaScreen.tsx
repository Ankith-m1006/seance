import { useMemo, useState } from 'react';
import { buildJudgeRequest, toJudgedRules } from '../core/judged';
import { extractPersona, toSteering, toSystemPrompt, type Rule } from '../core/persona';
import type { Exchange } from '../core/types';
import { PortScreen } from '../port/PortScreen';
import { ProofScreen } from '../proof/ProofScreen';
import { HostsScreen } from '../hosts/HostsScreen';
import { MaskScreen } from '../mask/MaskScreen';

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
  const measured = useMemo(() => extractPersona(model, exchanges.map((e) => e.reply)), [model, exchanges]);
  const [judged, setJudged] = useState<Rule[]>([]);
  const [judging, setJudging] = useState<'idle' | 'busy' | 'error'>('idle');
  const persona = useMemo(() => ({ ...measured, rules: [...measured.rules, ...judged] }), [measured, judged]);
  const [copied, setCopied] = useState(false);
  const [revival, setRevival] = useState<{ system: string; messages: string[]; originals: string[]; replies: string[] } | null>(null);
  async function findDeeper() {
    setJudging('busy');
    try {
      // only the cleaned (scrubbed) exchanges leave the device
      const r = await fetch('/api/judge-rules', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(buildJudgeRequest(model, exchanges)) });
      if (!r.ok) throw new Error(String(r.status));
      setJudged(toJudgedRules(await r.json()));
      setJudging('idle');
    } catch {
      setJudging('error');
    }
  }
  const f = persona.fingerprint;
  const pct = (x: number) => `${Math.round(x * 100)}%`;
  return (
    <>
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
              <span className="muted">{r.kind === 'measured' ? ` · holds for ${pct(r.observed)} of the original replies` : ' · judged by AI from the cleaned replies'}</span>
            </li>
          ))}
        </ul>
      )}
      <button onClick={() => void findDeeper()} disabled={judging === 'busy' || exchanges.length < 3}>
        {judging === 'busy' ? 'Reading the replies...' : judged.length ? `Found ${judged.length} situational rules` : 'Find situational rules (AI, cleaned text only)'}
      </button>
      {judging === 'error' && <p className="error">Could not reach the rule finder. Try again.</p>}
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
    <PortScreen persona={persona} exchanges={exchanges} onPorted={(system, messages, originals, replies) => setRevival({ system, messages, originals, replies })} />
    {revival && <ProofScreen voice={revival.system} messages={revival.messages} originals={revival.originals} revived={revival.replies} />}
    {revival && <HostsScreen persona={persona} system={revival.system} messages={revival.messages} originals={revival.originals} />}
    {revival && <MaskScreen persona={persona} system={revival.system} messages={revival.messages} />}
    </>
  );
}
