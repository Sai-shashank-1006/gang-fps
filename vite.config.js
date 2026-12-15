import { defineConfig } from 'vite';

export default defineConfig({
  // GitHub Pages serves the game at https://sai-shashank-1006.github.io/gang-fps/
  base: '/gang-fps/',
  // In dev, room sockets go through Vite to `wrangler dev`, so phones only need port 5173.
  server: { proxy: { '/room': { target: 'http://localhost:8787', ws: true } } },
});
