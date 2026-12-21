// Chamber platform — local / self-hosted server.
// Serves the website from public/ and the API from app.js (MongoDB). Run: npm start
// Reads MONGODB_URI from .env. Without it, `npm run dev` starts a throw-away in-memory MongoDB for testing.
const http = require('http');
const fs = require('fs');
const path = require('path');

try { process.loadEnvFile(path.join(__dirname, '.env')); } catch { /* no .env file — fine */ }

const PORT = Number(process.env.PORT) || 4300;
const PUBLIC_DIR = path.join(__dirname, 'public');

const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif',
  '.ico': 'image/x-icon', '.json': 'application/json', '.woff2': 'font/woff2' };

function serveStatic(req, res, pathname) {
  const file = path.normalize(path.join(PUBLIC_DIR, decodeURIComponent(pathname)));
  if (!file.startsWith(PUBLIC_DIR)) { res.writeHead(403); return res.end(); }
  fs.stat(file, (err, st) => {
    if (err || !st.isFile()) {
      if (path.extname(pathname)) { res.writeHead(404, { 'Content-Type': 'text/plain' }); return res.end('Not found'); }
      return serveStatic(req, res, '/index.html'); // SPA fallback
    }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream',
      'Cache-Control': 'no-cache', 'X-Content-Type-Options': 'nosniff' });
    fs.createReadStream(file).pipe(res);
  });
}

async function main() {
  if (!process.env.MONGODB_URI && process.argv.includes('--memory')) {
    const { MongoMemoryServer } = require('mongodb-memory-server');
    const mem = await MongoMemoryServer.create();
    process.env.MONGODB_URI = mem.getUri();
    console.log('Using a temporary in-memory MongoDB — data is lost when the server stops.');
  }
  if (!process.env.MONGODB_URI) {
    console.warn('\n  MONGODB_URI is not set. Put it in a .env file (see .env.example),\n  or run `npm run dev` to try the site with a temporary database.\n');
  }
  const { handle } = require('./app');
  const { getDb } = require('./db');
  if (process.env.MONGODB_URI) {
    try { await getDb(); console.log('Connected to MongoDB.'); } catch (e) { console.error('Could not connect to MongoDB:', e.message); }
  }

  http.createServer(async (req, res) => {
    if (await handle(req, res)) return;
    if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405); return res.end(); }
    const pathname = new URL(req.url, 'http://localhost').pathname;
    serveStatic(req, res, pathname === '/' ? '/index.html' : pathname);
  }).listen(PORT, () => console.log(`Chamber running at http://localhost:${PORT}`));
}
main();
