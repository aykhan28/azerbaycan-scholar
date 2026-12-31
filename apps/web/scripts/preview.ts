// Serves the static export under the configured base path, like GitHub Pages does.
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, join, resolve, sep } from 'node:path';
import { resolveBasePath } from '../lib/base-path.ts';

const root = resolve(import.meta.dirname, '../out');
const basePath = resolveBasePath(process.env.NEXT_PUBLIC_BASE_PATH);
const port = Number(process.env.PORT ?? 3000);

const contentTypes: Record<string, string> = {
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.ico': 'image/x-icon',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.txt': 'text/plain; charset=utf-8',
  '.wasm': 'application/wasm',
  '.woff2': 'font/woff2',
};

async function kind(path: string): Promise<'file' | 'directory' | null> {
  try {
    const info = await stat(path);
    return info.isDirectory() ? 'directory' : info.isFile() ? 'file' : null;
  } catch {
    return null;
  }
}

function decodePath(url: string): string | null {
  try {
    return decodeURIComponent(url.split('?')[0] ?? '/');
  } catch {
    return null;
  }
}

const server = createServer(async (request, response) => {
  const pathname = decodePath(request.url ?? '/');
  let file = join(root, '404.html');
  let status = 404;

  if (pathname?.startsWith(`${basePath}/`)) {
    const target = resolve(root, `.${pathname.slice(basePath.length)}`);
    if (target === root || target.startsWith(root + sep)) {
      const targetKind = await kind(target);
      if (targetKind === 'directory' && !pathname.endsWith('/')) {
        response.writeHead(301, { Location: `${encodeURI(pathname)}/` }).end();
        return;
      }
      const candidate = targetKind === 'directory' ? join(target, 'index.html') : target;
      if ((await kind(candidate)) === 'file') {
        file = candidate;
        status = 200;
      }
    }
  } else if (pathname === basePath) {
    response.writeHead(301, { Location: `${basePath}/` }).end();
    return;
  }

  response.writeHead(status, {
    'Content-Type': contentTypes[extname(file)] ?? 'application/octet-stream',
  });
  createReadStream(file)
    .on('error', () => response.end())
    .pipe(response);
});

if ((await kind(join(root, 'index.html'))) !== 'file') {
  console.error('apps/web/out is missing. Run "pnpm --filter web build" first.');
  process.exit(1);
}

server.listen(port, '127.0.0.1', () => {
  console.log(`Preview: http://localhost:${port}${basePath}/`);
});
