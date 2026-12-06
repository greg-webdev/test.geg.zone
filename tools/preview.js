const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { buildSite } = require('../scripts/site-build');
const { VALID_CREDS, parseCredentials } = require('../scripts/protect-content');

const DEFAULT_PORT = 8000;
const STAGE_SKIP_DIRS = new Set([
  '.git',
  '.github',
  '.agents',
  '.vscode',
  '.site-dist',
  'node_modules',
  'scripts',
  'tests',
  'tools',
  'docs'
]);
const STAGE_SKIP_FILES = new Set(['.gitignore']);

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
  '.wasm': 'application/wasm',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.pdf': 'application/pdf'
};

function copySiteTree(srcDir, destDir, isRoot = true) {
  fs.mkdirSync(destDir, { recursive: true });
  for (const entry of fs.readdirSync(srcDir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (isRoot && STAGE_SKIP_DIRS.has(entry.name)) continue;
      if (entry.name === '.git' || entry.name === '.site-dist' || entry.name === 'node_modules') continue;
      copySiteTree(path.join(srcDir, entry.name), path.join(destDir, entry.name), false);
    } else if (entry.isFile()) {
      if (isRoot && STAGE_SKIP_FILES.has(entry.name)) continue;
      fs.copyFileSync(path.join(srcDir, entry.name), path.join(destDir, entry.name));
    }
  }
}

/**
 * Build a fresh local preview copy of the site into distDir without mutating sourceDir.
 * @param {{ sourceDir: string, distDir: string, credentials?: string | Array<string | { user: string, pass: string }>, siteUrl?: string }} options
 */
function stagePreviewSite({ sourceDir, distDir, credentials, siteUrl }) {
  const resolvedSource = path.resolve(sourceDir);
  const resolvedDist = path.resolve(distDir);

  if (resolvedDist === resolvedSource) {
    throw new Error('Preview distDir must be different from sourceDir');
  }

  fs.rmSync(resolvedDist, { recursive: true, force: true });
  copySiteTree(resolvedSource, resolvedDist, true);

  const customCreds = parseCredentials(credentials);
  const usingCustomCreds = customCreds.length > 0;
  const effectiveCreds = usingCustomCreds ? customCreds : parseCredentials(VALID_CREDS);

  const build = buildSite({
    rootDir: resolvedDist,
    siteUrl,
    credentials: usingCustomCreds ? credentials : undefined,
    clean: true
  });

  return {
    distDir: resolvedDist,
    build,
    credSource: usingCustomCreds ? 'PROTECTED_CREDS' : 'VALID_CREDS (fallback)',
    usernames: effectiveCreds.map((c) => c.user)
  };
}

function getContentType(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  return MIME_TYPES[ext] || 'application/octet-stream';
}

function isInsideRoot(rootDir, targetPath) {
  const rel = path.relative(rootDir, targetPath);
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
}

function isExistingFile(filePath) {
  try {
    return fs.statSync(filePath).isFile();
  } catch (_) {
    return false;
  }
}

function isExistingDir(dirPath) {
  try {
    return fs.statSync(dirPath).isDirectory();
  } catch (_) {
    return false;
  }
}

/**
 * Resolve a URL pathname against distDir using GitHub Pages routing rules:
 * exact file, directory index.html (with trailing-slash redirect), clean .html URL, or 404.
 */
function resolveRequestPath(distDir, rawPathname) {
  let decoded;
  try {
    decoded = decodeURIComponent(rawPathname || '/');
  } catch (_) {
    return { status: 400 };
  }

  if (decoded.includes('\0')) {
    return { status: 400 };
  }

  const rootDir = path.resolve(distDir);
  const normalized = path.posix.normalize(decoded.startsWith('/') ? decoded : `/${decoded}`);
  const relPath = normalized.replace(/^\/+/, '');
  const candidate = path.resolve(rootDir, relPath);

  if (!isInsideRoot(rootDir, candidate)) {
    return { status: 403 };
  }

  if (isExistingFile(candidate)) {
    return { status: 200, filePath: candidate };
  }

  if (isExistingDir(candidate)) {
    if (!decoded.endsWith('/')) {
      return { status: 301, redirect: `${normalized}/` };
    }
    const indexFile = path.join(candidate, 'index.html');
    if (isExistingFile(indexFile)) {
      return { status: 200, filePath: indexFile };
    }
  }

  if (!decoded.endsWith('/') && relPath !== '') {
    const htmlCandidate = `${candidate}.html`;
    if (isInsideRoot(rootDir, htmlCandidate) && isExistingFile(htmlCandidate)) {
      return { status: 200, filePath: htmlCandidate };
    }
  }

  const notFoundFile = path.join(rootDir, '404.html');
  if (isExistingFile(notFoundFile)) {
    return { status: 404, filePath: notFoundFile };
  }
  return { status: 404 };
}

function createPreviewServer({ distDir }) {
  const rootDir = path.resolve(distDir);

  return http.createServer((req, res) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Method Not Allowed');
      return;
    }

    const parsedUrl = new URL(req.url || '/', 'http://localhost');
    const resolved = resolveRequestPath(rootDir, parsedUrl.pathname);

    if (resolved.status === 301 && resolved.redirect) {
      const location = parsedUrl.search ? `${resolved.redirect}${parsedUrl.search}` : resolved.redirect;
      res.writeHead(301, { Location: location, 'Cache-Control': 'no-store' });
      res.end();
      return;
    }

    if (resolved.status === 400) {
      res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Bad Request');
      return;
    }

    if (resolved.status === 403) {
      res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Forbidden');
      return;
    }

    if (!resolved.filePath) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(req.method === 'HEAD' ? undefined : 'Not Found');
      return;
    }

    const body = fs.readFileSync(resolved.filePath);
    res.writeHead(resolved.status, {
      'Content-Type': getContentType(resolved.filePath),
      'Content-Length': body.length,
      'Cache-Control': 'no-store'
    });
    res.end(req.method === 'HEAD' ? undefined : body);
  });
}

function parsePortArg(argv) {
  let port = DEFAULT_PORT;
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--port' && argv[i + 1] !== undefined) {
      const parsed = Number(argv[++i]);
      if (!Number.isInteger(parsed) || parsed < 0 || parsed > 65535) {
        throw new Error(`Invalid port: ${argv[i]}`);
      }
      port = parsed;
    } else if (argv[i].startsWith('--port=')) {
      const raw = argv[i].slice('--port='.length);
      const parsed = Number(raw);
      if (!Number.isInteger(parsed) || parsed < 0 || parsed > 65535) {
        throw new Error(`Invalid port: ${raw}`);
      }
      port = parsed;
    } else {
      throw new Error(`Unknown argument: ${argv[i]}`);
    }
  }
  return port;
}

if (require.main === module) {
  let port;
  try {
    port = parsePortArg(process.argv.slice(2));
  } catch (err) {
    console.error(`[PREVIEW] ${err.message}`);
    console.error('Usage: node tools/preview.js [--port <port>]');
    process.exit(1);
  }

  const repoRoot = path.resolve(__dirname, '..');
  const distDir = path.join(repoRoot, '.site-dist');
  const preview = stagePreviewSite({
    sourceDir: repoRoot,
    distDir,
    credentials: process.env.PROTECTED_CREDS
  });

  const server = createPreviewServer({ distDir: preview.distDir });
  server.listen(port, '127.0.0.1', () => {
    const actualPort = server.address().port;
    const baseUrl = `http://localhost:${actualPort}`;
    console.log(
      `[PREVIEW] Built .site-dist/ (${preview.build.inject.updated} HTML files updated, ${preview.build.inject.protectedCount} Protected Pages).`
    );
    console.log(`[PREVIEW] Credentials: ${preview.credSource} (users: ${preview.usernames.join(', ')})`);
    console.log(`[PREVIEW] Serving ${baseUrl}/ (Protected Page: ${baseUrl}/encrypted/)`);
    console.log('[PREVIEW] Press Ctrl+C to stop.');
  });
}

module.exports = {
  DEFAULT_PORT,
  stagePreviewSite,
  resolveRequestPath,
  createPreviewServer,
  parsePortArg
};
