import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { devanalyst } from '@devanalyst/vite-plugin';
import { mockApi } from './mock-api.ts';

export default defineConfig(({ mode }) => ({
  plugins: [
    mockApi(),
    react(),
    devanalyst({ preanalysis: { enabled: true, backgroundAI: mode === 'full' } }),
  ],
}));
