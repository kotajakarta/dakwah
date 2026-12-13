import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, '..', '');
  const backendPort = env.BACKEND_PORT || env.PORT || '3001';
  const frontendPort = Number(env.FRONTEND_PORT || '5173');

  return {
    envDir: '..',
    plugins: [react(), tailwindcss()],
    server: {
      port: frontendPort,
      strictPort: true,
      allowedHosts: ['.ts.net', 'localhost', '127.0.0.1'],
      proxy: {
        '/api': {
          target: `http://127.0.0.1:${backendPort}`,
          changeOrigin: true,
        },
      },
    },
  };
});
