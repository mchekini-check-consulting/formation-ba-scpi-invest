import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    // Appels au backend en local : /api -> backend lancé sur le poste (src/api.js : apiBase)
    proxy: {
      // Backend societe-gestion (SCPI simulée, port 8081) : avant /api, plus général
      '/api/societe-gestion': {
        target: 'http://localhost:8081',
        rewrite: (path) => path.replace(/^\/api\/societe-gestion/, ''),
      },
      // Backend banque-investisseur (banque simulée, port 8082) : avant /api, plus général
      '/api/banque-investisseur': {
        target: 'http://localhost:8082',
        rewrite: (path) => path.replace(/^\/api\/banque-investisseur/, ''),
      },
      '/api': {
        // BACKEND_URL : autre backend local (tests de bout en bout, playwright.config.ts)
        target: process.env.BACKEND_URL ?? 'http://localhost:8080',
        rewrite: (path) => path.replace(/^\/api/, ''),
      },
    },
  },
  // Tests unitaires (vitest) : DOM simulé par jsdom
  test: {
    environment: 'jsdom',
    coverage: {
      include: ['src/**/*.{js,jsx}'], // pas les css / images importés
      exclude: ['src/main.jsx'], // mêmes exclusions que sonar.coverage.exclusions
    },
  },
});
