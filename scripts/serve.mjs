import http from 'node:http';
import fs from 'node:fs/promises';

const html = 'text/html; charset=utf-8';
const assets = {
 'app.js': 'text/javascript; charset=utf-8',
 'styles.css': 'text/css; charset=utf-8',
 'manifest.webmanifest': 'application/manifest+json',
 'icon.svg': 'image/svg+xml',
};
const files = new Map([['/', ['index.html', html]], ['/index.html', ['index.html', html]]]);
for (const [asset, type] of Object.entries(assets)) files.set('/' + asset, [asset, type]);
for (const page of ['app', 'faucet', 'playground']) {
 const route = '/' + page;
 const entry = [page + '/index.html', html];
 for (const path of [route, route + '/', route + '/index.html']) files.set(path, entry);
 // Older pages may still ask for assets relative to their route.
 for (const [asset, type] of Object.entries(assets)) files.set(route + '/' + asset, [asset, type]);
}

const portFlag = process.argv.indexOf('--port');
const port = portFlag >= 0 ? Number(process.argv[portFlag + 1]) : 5173;
http.createServer(async (req, res) => {
 const entry = files.get(new URL(req.url, 'http://localhost').pathname);
 if (!entry) {
  res.writeHead(404).end('Not found');
  return;
 }
 const [file, type] = entry;
 try {
  const contents = await fs.readFile(new URL('../dist/' + file, import.meta.url));
  res.writeHead(200, {'Content-Type': type, 'Cache-Control': 'no-cache'});
  res.end(req.method === 'HEAD' ? undefined : contents);
 } catch (error) {
  const missing = error.code === 'ENOENT';
  res.writeHead(missing ? 404 : 500).end(missing ? 'Build asset missing. Run npm run build.' : 'Unable to read build asset.');
 }
}).listen(port, '0.0.0.0', () => console.log(`RangeMandate running on http://localhost:${port}`));
