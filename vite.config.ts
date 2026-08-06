import fs from 'fs';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import dotenv from 'dotenv';
import {defineConfig, loadEnv} from 'vite';

export default defineConfig(({mode}) => {
  const env = loadEnv(mode, '.', '');
  const backendEnvPath = path.resolve(__dirname, 'backend/.env');
  const backendEnv = fs.existsSync(backendEnvPath)
    ? dotenv.parse(fs.readFileSync(backendEnvPath))
    : {};
  const stripWrappingQuotes = (value?: string) => value?.replace(/^"|"$/g, '');
  const resolveEnvReference = (value?: string) => {
    const normalized = stripWrappingQuotes(value);
    const match = normalized?.match(/^\$\{([A-Z0-9_]+)\}$/);
    if (!match) {
      return normalized;
    }

    const referencedKey = match[1];
    return stripWrappingQuotes(backendEnv[referencedKey]) || normalized;
  };
  const apiTarget = env.VITE_API_URL || 'http://localhost:8000';
  const outDir = env.VITE_OUT_DIR || 'dist';
  const isLaravelOut = outDir.replace(/\\/g, '/').startsWith('backend/public');
  const appTitle =
    env.VITE_APP_NAME ||
    resolveEnvReference(backendEnv.VITE_APP_NAME) ||
    stripWrappingQuotes(backendEnv.APP_NAME) ||
    'Strauss Daly Contract Management';
  return {
    plugins: [
      react(),
      tailwindcss(),
      {
        name: 'inject-app-title',
        transformIndexHtml(html) {
          return html.replace(/<title>.*<\/title>/, `<title>${appTitle}</title>`);
        },
      },
    ],
    define: {
      'process.env.GEMINI_API_KEY': JSON.stringify(env.GEMINI_API_KEY),
    },
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modifyâfile watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      proxy: {
        '/api': {
          target: apiTarget,
          changeOrigin: true,
        },
        '/sanctum/csrf-cookie': {
          target: apiTarget,
          changeOrigin: true,
        },
      },
    },
    build: {
      outDir,
      emptyOutDir: !isLaravelOut,
    },
  };
});
