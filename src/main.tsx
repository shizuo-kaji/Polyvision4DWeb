import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import './styles.css';

if (import.meta.env.DEV) {
  // handles for debugging from the browser console
  void Promise.all([import('./render/engineRef'), import('./state/scene'), import('./state/store'), import('./lab/session')]).then(
    ([e, s, st, lab]) => Object.assign(window, { __pv: { engineRef: e.engineRef, scene: s.scene, store: st.useStore, lab: lab.useLab } }),
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
