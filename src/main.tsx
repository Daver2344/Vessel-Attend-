import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import { LandingPage } from './components/LandingPage';
import { AppAccessGate } from './components/AppAccessGate';
import './index.css';

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    void navigator.serviceWorker.register('/sw.js').catch(() => undefined);
  });
}

const isApplicationPath = /^\/app\/?$/.test(window.location.pathname);
createRoot(document.getElementById('root')!).render(
  isApplicationPath ? <AppAccessGate><App /></AppAccessGate> : <LandingPage />,
);
