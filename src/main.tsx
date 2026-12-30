import '@fontsource-variable/nunito';
import './styles.css';
import './themes.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { storeOffline } from './offline';

void navigator.storage?.persist?.();
if (document.readyState === 'complete') void storeOffline();
else window.addEventListener('load', () => void storeOffline());
createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);
