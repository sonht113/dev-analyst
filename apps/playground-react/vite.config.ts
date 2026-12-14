import { demoApi } from './demo-api.js';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { devanalyst } from '@sonht113/vite-plugin';

// Opt-in: sends the Japanese texts in src/ to the local Claude Code account for translation.
const ai = process.env['DEVANALYST_AI'] === '1';

export default defineConfig({
  plugins: [
    demoApi(),
    react(),
    devanalyst(ai ? { config: { ai: { enabled: true, permittedPaths: ['src/**'] } } } : {}),
  ],
});
