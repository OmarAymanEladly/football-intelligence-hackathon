import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react()],
  server: { port: 5173, proxy: { '/api': 'http://localhost:8000' } },
  preview: { port: 4173 },
  build: { target: 'es2022' },
  test: { environment: 'jsdom', include: ['tests/**/*.test.{ts,tsx}'] }
});
