import { fileURLToPath } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

/**
 * One code base, two web apps:
 * - staff (default):          `vite`                  -> http://localhost:5173
 * - candidate (`--mode candidate`): `vite --mode candidate` -> http://localhost:5174
 * The mode decides which pages exist (see src/lib/portal.ts).
 */
export default defineConfig(({ mode }) => {
  const candidate = mode === 'candidate';
  return {
    plugins: [react(), tailwindcss()],
    resolve: {
      alias: {
        // Consume the shared package from source so the web app needs no prebuild.
        '@induction/shared': fileURLToPath(
          new URL('../../packages/shared/src/index.ts', import.meta.url),
        ),
      },
    },
    build: {
      outDir: candidate ? 'dist-candidate' : 'dist',
      // The largest chunks load on demand: the realistic 3D presenter (Three.js, ~710 kB, only
      // when a realistic presenter is on screen) and the Excel writer (~500 kB, only on export).
      chunkSizeWarningLimit: 750,
    },
    server: {
      port: candidate ? 5174 : 5173,
      strictPort: true,
      // xfwd: pass the browser's address on, so the API's per-address sign-in limit sees it.
      proxy: { '/api': { target: 'http://localhost:3000', changeOrigin: true, xfwd: true } },
    },
    preview: { port: candidate ? 4174 : 4173 },
  };
});
