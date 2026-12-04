import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { applyThemeVars } from './theme';
import './styles/tokens.css';
import './styles/app.css';

applyThemeVars();
createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);
