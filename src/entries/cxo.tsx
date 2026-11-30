import React from 'react';
import { createRoot } from 'react-dom/client';
import CxoApp from '../app/CxoApp';
import { registerSW } from './pwa';

createRoot(document.getElementById('root')!).render(<CxoApp />);
registerSW();
