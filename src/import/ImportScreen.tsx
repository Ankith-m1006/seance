import { useMemo, useState } from 'react';
import { parseFile } from '../core/parse';
import { cleanAndSummarise, type Summary } from '../core/pipeline';
import { listModels, selectModel } from '../core/select';
import { ImportError, MAX_FILE_BYTES, type Conversation, type Exchange, type PiiType } from '../core/types';

const PII_LABEL: Record<PiiType, string> = { EMAIL: 'emails', PHONE: 'phone numbers', CARD: 'card numbers', IP: 'IP addresses', URL: 'links', NAME: 'names' };

/**
 * Task 8: import screen. Everything here runs in the browser; there is no network call in this component (Req 3.3).
 */
export function ImportScreen({ onReady }: { onReady?: (exchanges: Exchange[], model: string) => void }) {
  const [convs, setConvs] = useState<Conversation[] | null>(null);
  const [fileName, setFileName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [model, setModel] = useState('');
  const [names, setNames] = useState('');
  const [result, setResult] = useState<{ exchanges: Exchange[]; summary: Summary } | null>(null);
  const [showSample, setShowSample] = useState(false);

  const models = useMemo(() => (convs ? listModels(convs) : []), [convs]);

  async function onFile(file: File | undefined) {
    setError(null);
    setResult(null);
    setConvs(null);
    if (!file) return;
    if (file.size > MAX_FILE_BYTES) {
      setError(`This file is ${(file.size / 1048576).toFixed(0)} MB. The limit is 50 MB.`);
      return;
    }
    try {
      const { conversations } = parseFile(await file.text(), file.name);
      setFileName(file.name);
      setConvs(conversations);
      const m = listModels(conversations);
      setModel(m[0]?.model ?? '');
    } catch (e) {
      setError(e instanceof ImportError ? `${e.message} Séance reads: ${e.expected.join(', ')}.` : 'This file could not be read.');
    }
  }

  function clean() {
    if (!convs || !model) return;
    const nameList = names.split(',').map((n) => n.trim()).filter(Boolean);
    setResult(cleanAndSummarise(convs, selectModel(convs, model), nameList));
    setShowSample(false);
  }

  const s = result?.summary;
  return (
    <section className="card">
      <h2>1. Bring the conversations</h2>
      <p className="muted">Your file never leaves this device. Personal data is removed here, in your browser, before anything else happens.</p>
      <label className="drop">
        <input type="file" accept=".json,.csv,application/json,text/csv" onChange={(e) => void onFile(e.target.files?.[0])} />
        <span>{fileName ? `Loaded: ${fileName}` : 'Choose your ChatGPT export (conversations.json), a JSON or a CSV file'}</span>
      </label>
      {error && <p className="error" role="alert">{error}</p>}

      {convs && (
        <>
          <h2>2. Choose the model to bring back</h2>
          {models.length === 0 ? (
            <p className="error">No assistant replies found in this file.</p>
          ) : (
            <div className="models">
              {models.map((m) => (
                <label key={m.model} className={m.model === model ? 'model on' : 'model'}>
                  <input type="radio" name="model" checked={m.model === model} onChange={() => setModel(m.model)} />
                  {m.model} <span className="muted">· {m.replies} replies</span>
                </label>
              ))}
            </div>
          )}
          <label className="names">
            Names to hide (comma separated, optional)
            <input value={names} onChange={(e) => setNames(e.target.value)} placeholder="e.g. Priya, Rahul, Acme Corp" />
          </label>
          <button className="primary" onClick={clean} disabled={!model}>
            Clean and summarise
          </button>
        </>
      )}

      {s && (
        <div className="summary">
          <h2>3. What Séance kept</h2>
          <p>
            <b>{s.replies}</b> replies from <b>{s.conversations}</b> conversations by <b>{model}</b>.
          </p>
          <p>
            Removed on this device:{' '}
            {(Object.keys(s.scrubbed) as PiiType[])
              .filter((k) => s.scrubbed[k] > 0)
              .map((k) => `${s.scrubbed[k]} ${PII_LABEL[k]}`)
              .join(', ') || 'nothing personal found'}
            .
          </p>
          {s.weak && <p className="warn">Only {s.replies} replies. The recovered persona may be weak; 20 or more works better.</p>}
          <button onClick={() => setShowSample((v) => !v)}>{showSample ? 'Hide sample' : 'Show 5 sample replies'}</button>
          {showSample && (
            <ol className="sample">
              {s.sample.map((e, i) => (
                <li key={i}>
                  <div className="ctx">{e.context || '(no user message)'}</div>
                  <div className="reply">{e.reply}</div>
                </li>
              ))}
            </ol>
          )}
          {onReady && (
            <button className="primary" onClick={() => onReady(result!.exchanges, model)}>
              Continue to the séance →
            </button>
          )}
        </div>
      )}
    </section>
  );
}
