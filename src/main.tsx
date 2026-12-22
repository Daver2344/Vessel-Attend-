import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import { LandingPage } from './components/LandingPage';
import { AppAccessGate } from './components/AppAccessGate';
import './index.css';

if ('serviceWorker' in navigator) {
  void navigator.serviceWorker.getRegistrations()
    .then((registrations) => Promise.all(registrations.map((registration) => registration.unregister())))
    .then(() => 'caches' in window
      ? caches.keys().then((keys) => Promise.all(keys
        .filter((key) => key.startsWith('vhm-app-shell-'))
        .map((key) => caches.delete(key))))
      : undefined)
    .catch(() => undefined);
}

const isApplicationPath = /^\/app\/?$/.test(window.location.pathname);
createRoot(document.getElementById('root')!).render(
  isApplicationPath ? <AppAccessGate><App /></AppAccessGate> : <LandingPage />,
);
