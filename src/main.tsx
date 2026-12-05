import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import { lazy, Suspense } from 'react';
const ReaderPreview = import.meta.env.VITE_READER_PREVIEW === 'true' ? lazy(() => import('./components/ReaderPreview')) : null;
import { AppDialogProvider } from './components/AppDialogs';
import './styles.css';
import './theme-palettes.css';
import './components/interface-refinements.css';
import { registerOfflineApp } from './lib/offline';

registerOfflineApp();

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <AppDialogProvider>{ReaderPreview ? <Suspense fallback={<main>Opening preview…</main>}><ReaderPreview /></Suspense> : <App />}</AppDialogProvider>
  </React.StrictMode>,
);
