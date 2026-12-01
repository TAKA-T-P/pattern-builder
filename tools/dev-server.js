/**
 * ローカル開発用の静的ファイルサーバー（依存パッケージなし）。
 *   node tools/dev-server.js [port]
 * http://localhost:8000/ と、GitHub Pages のサブディレクトリを想定した
 * http://localhost:8000/pattern-builder/ の両方で同じファイルを配信する。
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const port = Number(process.argv[2] ?? process.env.PORT ?? 8000);
const SUBDIR = '/pattern-builder';

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.md': 'text/markdown; charset=utf-8',
};

const server = http.createServer((req, res) => {
  let urlPath = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
  if (urlPath === SUBDIR) {
    res.writeHead(301, { Location: `${SUBDIR}/` });
    res.end();
    return;
  }
  if (urlPath.startsWith(`${SUBDIR}/`)) urlPath = urlPath.slice(SUBDIR.length);
  if (urlPath.endsWith('/')) urlPath += 'index.html';
  const filePath = path.resolve(root, `.${urlPath}`);
  if (!filePath.startsWith(root) || filePath.includes(`${path.sep}node_modules${path.sep}`)) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }
  fs.readFile(filePath, (err, data) => {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not found');
      return;
    }
    res.writeHead(200, {
      'Content-Type': TYPES[path.extname(filePath).toLowerCase()] ?? 'application/octet-stream',
      'Cache-Control': 'no-cache',
    });
    res.end(data);
  });
});

server.listen(port, () => {
  console.log(`パターン・ビルダー: http://localhost:${port}/`);
  console.log(`GitHub Pages 想定 : http://localhost:${port}${SUBDIR}/`);
});
