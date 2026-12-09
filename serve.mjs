import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const paths = new Map([
  ['/', ['index.html', 'text/html; charset=utf-8']],
  ['/demo.js', ['demo.js', 'text/javascript; charset=utf-8']],
  ['/recovery.js', ['recovery.js', 'text/javascript; charset=utf-8']],
  ['/style.css', ['style.css', 'text/css; charset=utf-8']]
]);

export function createDemoServer(root = new URL('./dist/', import.meta.url)) {
  return createServer(async (req, res) => {
    const file = paths.get(req.url?.split('?')[0]);
    if (!['GET', 'HEAD'].includes(req.method)) return res.writeHead(405, { Allow: 'GET, HEAD' }).end();
    if (!file) return res.writeHead(404).end();
    try {
      const body = await readFile(new URL(file[0], root));
      res.writeHead(200, { 'Content-Type': file[1], 'X-Content-Type-Options': 'nosniff' }).end(req.method === 'HEAD' ? undefined : body);
    } catch {
      res.writeHead(500).end('Run npm run build before starting the demo server.');
    }
  });
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const port = process.env.PORT ? Number(process.env.PORT) : 4173;
  createDemoServer().listen(port, '127.0.0.1', function () {
    console.log('Realtime Session Recovery Lab: http://127.0.0.1:' + this.address().port);
  });
}
