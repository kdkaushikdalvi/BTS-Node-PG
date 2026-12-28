import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import basicSsl from '@vitejs/plugin-basic-ssl'

export default defineConfig({
  // HTTPS (self-signed) so phones on the LAN are allowed to use the camera.
  plugins: [react(), basicSsl()],
  server: {
    port: 5174,
    strictPort: true,
    allowedHosts: ['.loca.lt'],
    // The browser calls /api on this server (same origin, also over HTTPS from phones);
    // Vite forwards it to the Node backend.
    proxy: {
      '/api': 'http://localhost:3001',
    },
  },
})
