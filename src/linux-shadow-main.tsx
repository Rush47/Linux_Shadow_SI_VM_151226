import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './linux-shadow-App';
import './linux-shadow-index.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
