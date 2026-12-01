import { defineConfig } from '@sonht113/vite-plugin';

export default defineConfig({
  source: { include: ['src/**'] },
  analysis: { depth: 'standard' },
  inspector: { language: 'vi' },
  ai: { enabled: false },
});
