import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { MantineProvider, createTheme } from '@mantine/core';
import '@mantine/core/styles.css';
import './design/edge-tokens.css';
import './styles.css';
import { sentriFaceTheme } from './design/edge-theme.js';
import { App } from './App.jsx';

const theme = createTheme(sentriFaceTheme);

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <MantineProvider theme={theme} defaultColorScheme="auto">
      <App />
    </MantineProvider>
  </StrictMode>,
);
