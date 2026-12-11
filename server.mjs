import http from 'node:http';
import {access, readFile} from 'node:fs/promises';
import {resolve, extname, sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import handler from './api/jarvis.js';
import plivoHandler from './api/plivo.js';
import {MAX_AUDIO_JSON_BYTES} from './lib/maya.js';
import deployment from './vercel.json' with {type: 'json'};

try {
  process.loadEnvFile('.env.local');
} catch (error) {
  if (error.code !== 'ENOENT') throw error;
}

const root = fileURLToPath(new URL('./dist', import.meta.url));
try {
  await access(resolve(root, 'index.html'));
} catch {
  console.error('MAYA frontend build is missing. Run npm run build before starting the server.');
  process.exit(1);
}
const types = {'.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css',
  '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.woff2': 'font/woff2'};
const securityHeaders = deployment.headers.find(rule => rule.source === '/(.*)').headers;
const port = Number(process.env.PORT || 3000);
const host = process.env.MAYA_LISTEN_HOST || (process.env.NODE_ENV === 'production' ? '0.0.0.0' : '127.0.0.1');

const server = http.createServer(async (req, res) => {
  for (const {key, value} of securityHeaders) res.setHeader(key, value);
  try {
    const path = new URL(req.url, 'http://localhost').pathname;
    if (path === '/api/jarvis' || path === '/api/plivo') {
      const chunks = [];
      let size = 0;
      const limit = path === '/api/plivo' ? 16 * 1024 : MAX_AUDIO_JSON_BYTES + 4096;
      for await (const chunk of req) {
        size += chunk.length;
        if (size > limit) {
          res.writeHead(413, {'Content-Type': 'application/json'});
          return res.end(JSON.stringify({error: 'Request is too large.'}));
        }
        chunks.push(chunk);
      }
      req.body = Buffer.concat(chunks).toString('utf8');
      res.status = status => (res.statusCode = status, res);
      res.json = body => {
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify(body));
      };
      res.send = body => res.end(body);
      return await (path === '/api/plivo' ? plivoHandler : handler)(req, res);
    }
    const target = resolve(root, '.' + (path === '/' ? '/index.html' : path));
    if (!target.startsWith(root + sep)) {
      res.writeHead(403);
      return res.end();
    }
    const body = await readFile(target);
    res.setHeader('Content-Type', types[extname(target)] || 'application/octet-stream');
    res.end(body);
  } catch {
    if (!res.headersSent) res.writeHead(404);
    res.end('Not found');
  }
});
server.listen(port, host, () => console.log('B4U MAYA listening on port ' + server.address().port));
