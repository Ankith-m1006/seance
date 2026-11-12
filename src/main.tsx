import { StrictMode, useState } from 'react';
import { createRoot } from 'react-dom/client';
import type { Exchange } from './core/types';
import { ImportScreen } from './import/ImportScreen';
import { PersonaScreen } from './persona/PersonaScreen';
import './styles.css';

function App() {
  const [ready, setReady] = useState<{ exchanges: Exchange[]; model: string } | null>(null);
  return (
    <>
      <header className="hero">
        <h1>Séance</h1>
        <p>Bring a retired AI model's voice back, on a model you can still use, and measure how close it is.</p>
      </header>
      <main>
        <ImportScreen onReady={(exchanges, model) => setReady({ exchanges, model })} />
        {ready && <PersonaScreen model={ready.model} exchanges={ready.exchanges} />}
      </main>
    </>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
