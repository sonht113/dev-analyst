import process from 'node:process';
import { defineConfig } from '@sonht113/vite-plugin';

export default defineConfig({
  source: { include: ['src/**'] },
  analysis: { depth: 'standard' },
  inspector: { language: 'vi' },
  // DEVANALYST_AI=1 allows Japanese source text to be sent to Claude Code for translation.
  ai: { enabled: process.env['DEVANALYST_AI'] === '1', permittedPaths: ['src/**'] },
});
