import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { devanalyst } from '@sonht113/vite-plugin';
import { mockApi } from './mock-api.ts';

export default defineConfig({ plugins: [mockApi(), react(), devanalyst()] });
