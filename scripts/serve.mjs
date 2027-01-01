// Local server with the same routes and headers as vercel.json. npm run serve [-- port [folder]]
import { createServer } from 'node:http';
import { readFileSync, existsSync, statSync } from 'node:fs';
import { resolve, extname, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.txt': 'text/plain', '.json': 'application/json', '.xml': 'application/xml; charset=utf-8' };
export function start(port = 4173, dir = `${root}/dist`) {
  const rules = JSON.parse(readFileSync(`${root}/vercel.json`, 'utf8')).headers.map((r) => [new RegExp(`^${r.source}$`), r.headers]);
  const server = createServer((req, res) => {
    const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    let file = resolve(dir, '.' + path), code = 200;
    if (!file.startsWith(resolve(dir))) file = '';
    if (file && existsSync(file) && statSync(file).isDirectory()) file += '/index.html';
    if (!file || !existsSync(file)) { file = `${dir}/404.html`; code = 404; }
    res.setHeader('Content-Type', TYPES[extname(file)] || 'application/octet-stream');
    for (const [re, hs] of rules) if (re.test(path)) for (const h of hs) if (code === 200 || h.key !== 'Content-Type') res.setHeader(h.key, h.value);
    res.writeHead(code); res.end(req.method === 'HEAD' ? undefined : readFileSync(file));
  });
  return new Promise((ok) => server.listen(port, '127.0.0.1', () => ok(server)));
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const s = await start(Number(process.argv[2]) || 4173, process.argv[3] && resolve(process.argv[3]));
  console.log(`http://127.0.0.1:${s.address().port}`);
}
