import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './Linux_Shadow_App';
import { LinuxShadowErrorBoundary } from './Linux_Shadow_ErrorBoundary';
import './Linux_Shadow_index.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <LinuxShadowErrorBoundary><App /></LinuxShadowErrorBoundary>
  </StrictMode>
);
