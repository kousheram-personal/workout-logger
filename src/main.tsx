import '@fontsource/barlow-condensed/700.css';
import './styles.css';
import './looks.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';

void navigator.storage?.persist?.();
createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);
