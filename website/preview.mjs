import { createServer } from 'node:http';
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { extname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const output = fileURLToPath(new URL('./dist/', import.meta.url));
const prefix = '/dev-analyst/';
const port = Number(process.env.DOCS_PORT ?? 4175);
const types = {
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.mp4': 'video/mp4',
  '.png': 'image/png',
  '.txt': 'text/plain; charset=utf-8',
  '.vtt': 'text/vtt; charset=utf-8',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
};

if (!(await stat(join(output, 'index.html')).catch(() => null))?.isFile()) {
  throw new Error('Run node website/build.mjs before starting the preview.');
}

createServer(async (request, response) => {
  try {
    const url = new URL(request.url, 'http://127.0.0.1');
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      response.writeHead(405, { Allow: 'GET, HEAD' }).end();
      return;
    }
    if (url.pathname === '/' || url.pathname === prefix.slice(0, -1)) {
      response.writeHead(302, { Location: prefix }).end();
      return;
    }
    if (!url.pathname.startsWith(prefix)) {
      response.writeHead(404).end('Không tìm thấy trang.');
      return;
    }
    const path = decodeURIComponent(url.pathname.slice(prefix.length));
    const target = resolve(output, path);
    const destination = relative(output, target);
    if (isAbsolute(destination) || destination === '..' || destination.startsWith(`..${sep}`)) {
      response.writeHead(404).end('Không tìm thấy trang.');
      return;
    }
    const isDirectory = (await stat(target).catch(() => null))?.isDirectory();
    if (isDirectory && !url.pathname.endsWith('/')) {
      response.writeHead(302, { Location: `${url.pathname}/${url.search}` }).end();
      return;
    }
    const file = isDirectory ? join(target, 'index.html') : target;
    const type = types[extname(file)];
    const info = type ? await stat(file).catch(() => null) : null;
    if (!info?.isFile()) {
      response.writeHead(404).end('Không tìm thấy trang.');
      return;
    }
    const headers = {
      'Content-Type': type,
      'Content-Length': info.size,
      'X-Content-Type-Options': 'nosniff',
    };
    let range;
    if (type === 'video/mp4') {
      headers['Accept-Ranges'] = 'bytes';
      const requested = request.headers.range?.match(/^bytes=(\d*)-(\d*)$/);
      if (requested && (requested[1] || requested[2])) {
        const [, first, last] = requested;
        const start = first ? Number(first) : Math.max(0, info.size - Number(last));
        const end = first && last ? Math.min(Number(last), info.size - 1) : info.size - 1;
        if (!Number.isSafeInteger(start) || start > end) {
          response.writeHead(416, { 'Content-Range': `bytes */${info.size}` }).end();
          return;
        }
        range = { start, end };
        headers['Content-Range'] = `bytes ${start}-${end}/${info.size}`;
        headers['Content-Length'] = end - start + 1;
      }
    }
    response.writeHead(range ? 206 : 200, headers);
    if (request.method === 'HEAD') {
      response.end();
      return;
    }
    const stream = createReadStream(file, range);
    stream.on('error', () => response.destroy());
    stream.pipe(response);
  } catch {
    response.writeHead(400).end('Yêu cầu không hợp lệ.');
  }
}).listen(port, '127.0.0.1', () => console.log(`Docs preview: http://127.0.0.1:${port}${prefix}`));
