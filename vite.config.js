import { defineConfig } from 'vite';

export default defineConfig({
  // Relative asset paths, so the build works at https://<user>.github.io/<repo>/ whatever the repo is called.
  base: './',
  // In dev, room sockets go through Vite to `wrangler dev`, so phones only need port 5173.
  server: { proxy: { '/room': { target: 'http://localhost:8787', ws: true } } },
});
