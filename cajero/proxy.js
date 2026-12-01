'use strict';
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { URL } = require('node:url');
const root = __dirname;
try {
  for (const line of fs.readFileSync(path.join(root, '.env'), 'utf8').split(/\r?\n/)) {
    const item = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (!item) continue;
    const valor = item[2].replace(/^['"]|['"]$/g, '');
    // El .env es la fuente de verdad. Si la variable ya venía exportada en
    // el entorno (un `export` viejo), la pisamos: si no, un ATM_PROXY_PORT
    // desactualizado seguía mandando sobre el .env.
    if (process.env[item[1]] !== undefined && process.env[item[1]] !== valor) {
      console.warn(`[proxy] ${item[1]} ya estaba en el entorno; se usa la del .env`);
    }
    process.env[item[1]] = valor;
  }
} catch (_) {}
const backend = process.env.ATM_BACKEND_URL || 'http://localhost:8080';
const key = process.env.ATM_API_KEY;
const port = Number(process.env.ATM_PROXY_PORT || 5500);
const mime = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg' };
const routes = [
  { method: 'GET', re: /^\/cuentas\/([A-Za-z0-9-]+)$/, path: m => `/cajero/cuentas/${m[1]}` },
  { method: 'GET', re: /^\/operaciones\/([0-9a-f-]{36})$/, path: m => `/cajero/operaciones/${m[1]}` },
  { method: 'POST', re: /^\/pin\/validar$/, path: () => '/cajero/pin/validar' },
  { method: 'POST', re: /^\/operaciones$/, path: () => '/cajero/operaciones' }
];
function send(res, status, data) { res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(data)); }
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  if (url.pathname.startsWith('/atm-api/')) {
    const suffix = url.pathname.slice('/atm-api'.length);
    const route = routes.find(r => r.method === req.method && r.re.test(suffix));
    if (!route) return send(res, 404, { error: 'RUTA_NO_PERMITIDA', mensaje: 'Ruta no disponible.' });
    if (!key) return send(res, 503, { error: 'PROXY_NO_CONFIGURADO', mensaje: 'El proxy del cajero no está configurado.' });
    let body = '';
    try { for await (const chunk of req) { body += chunk; if (body.length > 16384) return send(res, 413, { error: 'SOLICITUD_GRANDE', mensaje: 'Solicitud no válida.' }); } if (body) JSON.parse(body); }
    catch (_) { return send(res, 400, { error: 'SOLICITUD_INVALIDA', mensaje: 'Solicitud no válida.' }); }
    const target = new URL(route.path(suffix.match(route.re)) + url.search, backend);
    try {
      const upstream = await fetch(target, { method: req.method, headers: { 'X-Atm-Key': key, ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body || undefined, signal: AbortSignal.timeout(12000) });
      res.writeHead(upstream.status, { 'Content-Type': upstream.headers.get('content-type') || 'application/json', 'Cache-Control': 'no-store' }); res.end(await upstream.text());
    } catch (_) { send(res, 502, { error: 'BACKEND_NO_DISPONIBLE', mensaje: 'No se pudo contactar al banco.' }); }
    return;
  }
  const segments = url.pathname.split('/').filter(Boolean);
  if (segments.some(s => s.startsWith('.'))) { res.writeHead(404); return res.end(); }
  // El mismo servidor sirve el cajero (raíz y /cajero) y el frontend del
  // banco (/frontend), para abrir los dos desde el mismo origen.
  if (url.pathname === '/frontend' || url.pathname === '/frontend/') {
    res.writeHead(302, { Location: '/frontend/dist/index.html' }); return res.end();
  }
  if (url.pathname === '/cajero' || url.pathname === '/cajero/') {
    res.writeHead(302, { Location: '/' }); return res.end();
  }
  let base = root;
  let rel = url.pathname;
  if (url.pathname.startsWith('/frontend/')) {
    base = path.resolve(__dirname, '..', 'frontend');
    rel = url.pathname.slice('/frontend'.length);
  } else if (url.pathname.startsWith('/cajero/')) {
    rel = url.pathname.slice('/cajero'.length);
  }
  const file = rel === '/' ? path.join(base, 'index.html') : path.resolve(base, '.' + decodeURIComponent(rel));
  if (!file.startsWith(base + path.sep)) { res.writeHead(403); return res.end(); }
  try { const data = await fs.promises.readFile(file); res.writeHead(200, { 'Content-Type': mime[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' }); res.end(data); }
  catch (_) { res.writeHead(404); res.end('Not found'); }
});
server.listen(port, '127.0.0.1', () => console.log(`ATM local disponible en http://localhost:${port}`));
