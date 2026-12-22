// Playing on one Wi-Fi without the internet: `npm run lan` builds the game, and this serves it from this computer on
// port 8080 and runs the same rooms as the Cloudflare server (room.js), 30 ticks a second. Phones and PCs on the same
// network open the address it prints; the page then finds its rooms here (net.js).
import { registerHooks } from 'node:module';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { networkInterfaces } from 'node:os';
import { extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';

// room.js is written for Cloudflare: give it an empty DurableObject to build on.
registerHooks({
  resolve: (name, context, next) => name === 'cloudflare:workers'
    ? { url: 'data:text/javascript,export class DurableObject {}', shortCircuit: true } : next(name, context),
});
globalThis.TICK_MS = 1000 / 30;
const { Room } = await import('./room.js');

const PORT = +process.env.PORT || 8080, BASE = '/gang-fps/', DIST = fileURLToPath(new URL('../dist/', import.meta.url));
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp',
  '.svg': 'image/svg+xml', '.json': 'application/json', '.glb': 'model/gltf-binary', '.woff2': 'font/woff2', '.ico': 'image/x-icon' };

// The built game (dist), at the same address as on GitHub Pages.
const http = createServer(async (req, res) => {
  const path = decodeURIComponent(new URL(req.url, 'http://lan').pathname);
  if (!path.startsWith(BASE)) return res.writeHead(302, { Location: BASE }).end();
  const file = join(DIST, path.slice(BASE.length) || 'index.html');
  if (!file.startsWith(DIST)) return res.writeHead(403).end(); // no way out of dist
  try {
    res.writeHead(200, { 'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream' }).end(await readFile(file));
  } catch {
    res.writeHead(404).end('Not found');
  }
});

// ws://this-computer:8080/room/CODE: that room, made on first use.
const rooms = new Map();
const sockets = new WebSocketServer({ server: http }).on('connection', (ws, req) => {
  const url = new URL(req.url, 'http://lan'), code = url.pathname.match(/^\/room\/([A-Z0-9]{4})$/)?.[1];
  if (!code) return ws.close(4004, 'Room not found');
  if (!rooms.has(code)) rooms.set(code, new Room());
  rooms.get(code).connect(ws, url.searchParams);
});

sockets.on('error', e => { // the web server's errors come here too
  console.log(e.code === 'EADDRINUSE' ? `Port ${PORT} is taken by another program. Try another: set PORT=8081 and run npm run lan again.` : e.message);
  process.exit(1);
});
http.listen(PORT, () => {
  console.log('SkullBonk LAN server is on. Open this on any phone or PC on the same Wi-Fi (the Wi-Fi line):');
  for (const [name, list] of Object.entries(networkInterfaces())) for (const a of list) if (a.family === 'IPv4' && !a.internal) console.log(`  http://${a.address}:${PORT}${BASE}   (${name})`);
});
