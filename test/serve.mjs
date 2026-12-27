// Tiny static server for local use and tests. Also answers under /volunteer-hours/ like GitHub Pages.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
const types = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.wasm': 'application/wasm', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.png': 'image/png',
};
const port = Number(process.env.PORT || 8080);

createServer(async (request, response) => {
  try {
    let path = decodeURIComponent(new URL(request.url, 'http://x').pathname).replace(/^\/volunteer-hours(?=\/)/, '');
    if (path.endsWith('/')) path += 'index.html';
    const file = join(root, path);
    const type = types[extname(file)];
    if (!file.startsWith(root + sep) || !type || /(^|[\\/])(\.|node_modules)/.test(file.slice(root.length + 1))) throw new Error('no');
    const body = await readFile(file);
    response.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'no-cache' }).end(body);
  } catch {
    response.writeHead(404, { 'Content-Type': 'text/plain' }).end('Not found');
  }
}).listen(port, '127.0.0.1', () => console.log(`Open http://localhost:${port}/`));
