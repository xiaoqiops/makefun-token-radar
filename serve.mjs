// Dev-only static server for the built output dir (Node 22 stdlib only).
// Usage: node serve.mjs <root-dir> --port <n>
import { createServer } from 'node:http';
import { readFileSync, statSync } from 'node:fs';
import { join, resolve, normalize, extname, sep } from 'node:path';

const root = resolve(process.argv[2] || '.');
const portIndex = process.argv.indexOf('--port');
const port = portIndex === -1 ? 8123 : Number(process.argv[portIndex + 1]);
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.jpg': 'image/jpeg', '.png': 'image/png' };

createServer((req, res) => {
  let pathname;
  try { pathname = decodeURIComponent(new URL(req.url || '/', 'http://localhost').pathname); } catch { res.writeHead(400).end('bad request'); return; }
  if (pathname.endsWith('/')) pathname += 'index.html';
  const file = resolve(join(root, normalize(pathname)));
  if (file !== root && !file.startsWith(root + sep)) { res.writeHead(403).end('forbidden'); return; }
  try {
    const st = statSync(file);
    if (!st.isFile()) throw new Error('not a file');
    res.writeHead(200, { 'content-type': MIME[extname(file).toLowerCase()] || 'application/octet-stream', 'content-length': st.size, 'cache-control': 'no-store' });
    res.end(readFileSync(file));
  } catch { res.writeHead(404).end('not found'); }
}).listen(port, '127.0.0.1', () => process.stdout.write(`serving ${root} on 127.0.0.1:${port}\n`));
