import { defineConfig } from 'vite';

// Nastavení pro Tauri: pevný port a nemazat výstup v konzoli.
export default defineConfig({
  clearScreen: false,
  assetsInclude: ['**/*.bin'],
  server: { port: 1420, strictPort: true },
  build: { target: 'es2022', outDir: 'dist', emptyOutDir: true, chunkSizeWarningLimit: 2000 },
});
