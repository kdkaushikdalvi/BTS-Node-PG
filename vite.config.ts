import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import basicSsl from '@vitejs/plugin-basic-ssl'

export default defineConfig(({ command, mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  // Dev server only: prefill the login form with the admin account from .env.local.
  // Production builds get null, so the password never ends up in the deployed bundle.
  const devLogin = command === 'serve' && env.FIREBASE_IMPORT_EMPLOYEE_CODE && env.FIREBASE_IMPORT_PASSWORD
    ? { empcode: env.FIREBASE_IMPORT_EMPLOYEE_CODE, password: env.FIREBASE_IMPORT_PASSWORD }
    : null

  return {
  define: { __DEV_LOGIN__: JSON.stringify(devLogin) },
  // HTTPS (self-signed) so phones on the LAN are allowed to use the camera.
  plugins: [react(), basicSsl()],
  server: {
    port: 5174,
    strictPort: true,
    allowedHosts: ['.loca.lt'],
    proxy: {
      // Same-origin /api → json-server, so the HTTPS page never calls plain HTTP directly.
      '/api': {
        target: 'http://localhost:3001',
        rewrite: (path) => path.replace(/^\/api/, ''),
      },
    },
  },
  }
})
