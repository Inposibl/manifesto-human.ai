// Local server with the same routes and headers as vercel.json. npm run serve [-- port [folder]]
import { createServer } from 'node:http';
import { readFileSync, existsSync, statSync, realpathSync } from 'node:fs';
import { resolve, extname, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.txt': 'text/plain', '.json': 'application/json', '.xml': 'application/xml; charset=utf-8' };
// The settings of the host lie beside the built folder. A copy of the project, such as a rehearsal, has its own.
const beside = (dir) => [`${resolve(dir, '..')}/vercel.json`, `${root}/vercel.json`].find((f) => existsSync(f));
const meets = (q, c) => { const v = c.type === 'query' ? q.get(c.key) : null; return v !== null && (c.value === undefined || new RegExp(c.value).test(v)); };
export function start(port = 4173, dir = `${root}/dist`, settings = beside(dir)) {
  const config = JSON.parse(readFileSync(settings, 'utf8')), rules = config.headers.map((r) => [new RegExp(`^${r.source}$`), r.headers]);
  const server = createServer((req, res) => {
    const at = new URL(req.url, 'http://x'); let path; try { path = decodeURIComponent(at.pathname); } catch { path = '/404'; }
    // trailingSlash: false. One redirect, and the browser keeps the #anchor.
    if (config.trailingSlash === false && /^\/[^/\\].*\/$/.test(path)) { res.writeHead(308, { Location: at.pathname.replace(/\/+$/, '') + at.search }); res.end(); return; }
    // Redirects come before the files. The rest of the query goes along, and the browser keeps the #anchor.
    const to = (config.redirects || []).find((r) => r.source === path && (r.has || []).every((c) => meets(at.searchParams, c)) && !(r.missing || []).some((c) => meets(at.searchParams, c)));
    if (to) { res.writeHead(to.permanent === false ? 307 : 308, { Location: to.destination + at.search }); res.end(); return; }
    let file = resolve(dir, '.' + path), code = 200;
    if (!file.startsWith(resolve(dir))) file = '';
    if (file && existsSync(file) && statSync(file).isDirectory()) file += '/index.html';
    if (!file || !existsSync(file)) { file = `${dir}/404.html`; code = 404; }
    res.setHeader('Content-Type', TYPES[extname(file)] || 'application/octet-stream');
    for (const [re, hs] of rules) if (re.test(path)) for (const h of hs) if (code === 200 || h.key !== 'Content-Type') res.setHeader(h.key, h.value);
    res.writeHead(code); res.end(req.method === 'HEAD' ? undefined : readFileSync(file));
  });
  // An idle connection stays open. Otherwise the server could close it at the very moment the next request goes out on it.
  server.keepAliveTimeout = 0;
  return new Promise((ok) => server.listen(port, '127.0.0.1', () => ok(server)));
}
if (process.argv[1] && existsSync(process.argv[1]) && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const s = await start(Number(process.argv[2]) || 4173, process.argv[3] && resolve(process.argv[3]));
  console.log(`http://127.0.0.1:${s.address().port}`);
}
