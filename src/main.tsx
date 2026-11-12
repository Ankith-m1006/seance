import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { ImportScreen } from './import/ImportScreen';
import './styles.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <header className="hero">
      <h1>Séance</h1>
      <p>Bring a retired AI model's voice back, on a model you can still use, and measure how close it is.</p>
    </header>
    <main>
      <ImportScreen />
    </main>
  </StrictMode>,
);
