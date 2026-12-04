const fs = require('fs');
const path = require('path');
const vm = require('vm');
const {
  parseCredentials,
  isProtectedContent,
  isAlreadyProtected,
  wrapWith401Gate
} = require('./protect-content');

const DEFAULT_SITE_URL = 'https://geg.zone';
const GLOBAL_RUNTIME_MARKER = '__NG_GLOBAL_LOADED__';

const DEFAULT_IGNORE_DIRS = new Set([
  '.git',
  '.github',
  '.agents',
  '.vscode',
  '.site-dist',
  'node_modules',
  'scripts',
  'tests',
  'dist',
  'build'
]);

const SITEMAP_IGNORE_DIRS = ['sitemap', 'encrypted'];
const SITEMAP_EXCLUDE_NAMES = ['sitemap.html', '404.html'];
const INJECT_IGNORE_DIRS = ['mc2', 'mods', 'incari'];

function isGoogleVerificationFile(filePath) {
  const baseName = path.basename(filePath);
  return baseName.startsWith('google') && baseName.endsWith('.html');
}

function walkHtmlFiles(rootDir, options = {}) {
  const ignoreDirs = new Set([...DEFAULT_IGNORE_DIRS, ...(options.ignoreDirs || [])]);
  const excludeNames = new Set(options.excludeNames || []);
  const out = [];

  function walk(dir) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (!ignoreDirs.has(entry.name)) walk(fullPath);
      } else if (
        entry.isFile() &&
        entry.name.toLowerCase().endsWith('.html') &&
        !excludeNames.has(entry.name)
      ) {
        out.push(fullPath);
      }
    }
  }

  walk(rootDir);
  return out.sort();
}

function escapeMarkup(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function renderSitemapHtml(rootTree) {
  function renderTree(node) {
    let output = '';
    for (const dir of Object.keys(node._dirs).sort()) {
      output += `        <details class="tree-dir" open>\n          <summary class="folder">${escapeMarkup(dir)}/</summary>\n          <div class="nested">\n${renderTree(node._dirs[dir])}          </div>\n        </details>\n`;
    }
    for (const file of node._files.sort((a, b) => a.name.localeCompare(b.name))) {
      output += `        <div class="file"><a href="${escapeMarkup(file.url)}">${escapeMarkup(file.name)}</a></div>\n`;
    }
    return output;
  }

  const treeHtml = renderTree(rootTree);
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=5.0" />
  <title>sitemap</title>
  <style>
    * { box-sizing: border-box; -webkit-tap-highlight-color: transparent; }
    html { height: 100%; overflow-y: auto; scroll-behavior: smooth; }
    body { min-height: 100%; overflow-y: auto; -webkit-overflow-scrolling: touch; margin: 0; padding: 40px 24px; background: #000; color: #777; font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace; font-size: 13px; line-height: 1.8; }
    ::-webkit-scrollbar { width: 8px; height: 8px; }
    ::-webkit-scrollbar-track { background: transparent; }
    ::-webkit-scrollbar-thumb { background: #262626; border-radius: 4px; }
    ::-webkit-scrollbar-thumb:hover { background: #404040; }
    .wrap { max-width: 440px; margin: 0 auto; }
    .title-row { display: flex; align-items: center; justify-content: space-between; margin-bottom: 20px; }
    .title { color: #fff; font-weight: 600; letter-spacing: 0.05em; margin: 0; }
    .tree-ctrls { display: flex; gap: 8px; font-size: 11px; }
    .tree-ctrls button { background: #111; border: 1px solid #262626; color: #888; border-radius: 4px; padding: 2px 8px; cursor: pointer; font-family: inherit; font-size: 11px; transition: all 0.15s ease; }
    .tree-ctrls button:hover { color: #fff; border-color: #555; background: #1a1a1a; }
    details { margin: 2px 0; }
    summary { cursor: pointer; color: #aaa; list-style: none; user-select: none; display: flex; align-items: center; }
    summary::-webkit-details-marker { display: none; }
    summary:hover { color: #fff; }
    .folder::before { content: "+ "; color: #555; font-weight: bold; }
    details[open] > summary.folder::before { content: "- "; color: #555; font-weight: bold; }
    .nested { padding-left: 18px; border-left: 1px solid #1a1a1a; margin-left: 5px; }
    .file a { color: #888; text-decoration: none; display: inline-block; }
    .file a:hover { color: #fff; }
    .meta { margin-top: 32px; border-top: 1px solid #1a1a1a; padding-top: 12px; font-size: 12px; }
    .meta a { color: #444; text-decoration: none; }
    .meta a:hover { color: #888; }
    @media (max-width: 768px), (pointer: coarse) {
      body { padding: 24px 18px; font-size: 15px; line-height: 2.1; }
      .wrap { max-width: 100%; }
      .title-row { margin-bottom: 16px; }
      .title { font-size: 17px; }
      summary { padding: 6px 0; min-height: 38px; }
      .file a { padding: 6px 0; min-height: 38px; display: flex; align-items: center; }
      .nested { padding-left: 14px; margin-left: 4px; border-left: 1px solid #222; }
      .meta { margin-top: 28px; padding-top: 14px; font-size: 13px; }
      .meta a { display: inline-block; padding: 6px 0; }
    }
  </style>
</head>
<body>
  <div class="wrap">
    <div class="title-row">
      <div class="title">sitemap</div>
      <div class="tree-ctrls">
        <button type="button" id="expand-all">expand</button>
        <button type="button" id="collapse-all">collapse</button>
      </div>
    </div>
${treeHtml}
    <div class="meta">
      <a href="/sitemap/sitemap.xml">xml</a>
    </div>
  </div>
  <script>
    (function() {
      const isMobile = window.innerWidth <= 768;
      if (isMobile) {
        document.querySelectorAll(".tree-dir").forEach(function(dir, idx) {
          if (idx > 0) dir.removeAttribute("open");
        });
      }
      document.getElementById("expand-all")?.addEventListener("click", function() {
        document.querySelectorAll(".tree-dir").forEach(function(d) { d.setAttribute("open", ""); });
      });
      document.getElementById("collapse-all")?.addEventListener("click", function() {
        document.querySelectorAll(".tree-dir").forEach(function(d) { d.removeAttribute("open"); });
      });
    })();
  </script>
</body>
</html>`;
}

/**
 * Generate sitemap/sitemap.xml, sitemap/index.html, and sitemap.html,
 * excluding Protected Pages (encrypted/ and // protected-content headers).
 * @param {{ rootDir: string, siteUrl?: string }} options
 */
function generateSitemap({ rootDir, siteUrl = DEFAULT_SITE_URL }) {
  const baseUrl = String(siteUrl || DEFAULT_SITE_URL).replace(/\/+$/, '');
  const outputDir = path.join(rootDir, 'sitemap');
  fs.mkdirSync(outputDir, { recursive: true });

  const files = walkHtmlFiles(rootDir, {
    ignoreDirs: SITEMAP_IGNORE_DIRS,
    excludeNames: SITEMAP_EXCLUDE_NAMES
  });

  const pages = [];
  const rootTree = { _files: [], _dirs: {} };

  for (const filePath of files) {
    if (isGoogleVerificationFile(filePath)) continue;
    const content = fs.readFileSync(filePath, 'utf8');
    if (isProtectedContent(content, filePath, rootDir) || isAlreadyProtected(content)) {
      continue;
    }

    const relative = path.relative(rootDir, filePath).replace(/\\/g, '/');
    let urlPath = relative === 'index.html'
      ? '/'
      : '/' + relative.replace(/index\.html$/, '').replace(/\.html$/, '');
    if (urlPath !== '/' && urlPath.endsWith('/')) urlPath = urlPath.slice(0, -1);

    pages.push({
      loc: `${baseUrl}${urlPath === '/' ? '' : urlPath}`,
      path: urlPath
    });

    const parts = relative.split('/');
    let current = rootTree;
    for (let i = 0; i < parts.length - 1; i++) {
      const part = parts[i];
      if (!current._dirs[part]) current._dirs[part] = { _files: [], _dirs: {} };
      current = current._dirs[part];
    }

    let fileName = parts[parts.length - 1].replace(/\.html$/, '');
    if (urlPath === '/commands' || fileName === 'commands') {
      fileName = 'commands (MCStacker)';
    }

    current._files.push({ name: fileName, url: urlPath });
  }

  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n` +
    pages.map((p) => `  <url><loc>${escapeMarkup(p.loc)}</loc></url>`).join('\n') +
    `\n</urlset>`;

  const xmlPath = path.join(outputDir, 'sitemap.xml');
  const indexPath = path.join(outputDir, 'index.html');
  const htmlPath = path.join(rootDir, 'sitemap.html');
  const html = renderSitemapHtml(rootTree);

  fs.writeFileSync(xmlPath, xml, 'utf8');
  fs.writeFileSync(indexPath, html, 'utf8');
  fs.writeFileSync(htmlPath, html, 'utf8');

  return { pages, xmlPath, indexPath, htmlPath };
}

/**
 * Inject Global Runtime into eligible HTML files and encrypt Protected Pages.
 * @param {{ rootDir: string, credentials?: string | Array<string | { user: string, pass: string }>, siteGlobalPath?: string }} options
 */
function injectAndProtect({
  rootDir,
  credentials,
  siteGlobalPath = path.join(__dirname, 'site-global.js')
}) {
  if (!fs.existsSync(siteGlobalPath)) {
    throw new Error(`Missing Global Runtime source: ${siteGlobalPath}`);
  }
  const siteGlobalTag = `\n<script>\n${fs.readFileSync(siteGlobalPath, 'utf8')}\n</script>\n`;

  let updated = 0;
  let protectedCount = 0;
  let skipped = 0;

  for (const file of walkHtmlFiles(rootDir, { ignoreDirs: INJECT_IGNORE_DIRS })) {
    if (isGoogleVerificationFile(file)) {
      skipped++;
      continue;
    }

    const content = fs.readFileSync(file, 'utf8');
    if (isAlreadyProtected(content)) {
      skipped++;
      continue;
    }

    const needs401 = isProtectedContent(content, file, rootDir);
    if (content.includes(GLOBAL_RUNTIME_MARKER) && !needs401) {
      skipped++;
      continue;
    }

    let next = content;
    if (!next.includes(GLOBAL_RUNTIME_MARKER)) {
      const bodyIdx = next.lastIndexOf('</body>');
      const htmlIdx = next.lastIndexOf('</html>');
      if (bodyIdx !== -1) {
        next = next.slice(0, bodyIdx) + siteGlobalTag + next.slice(bodyIdx);
      } else if (htmlIdx !== -1) {
        next = next.slice(0, htmlIdx) + siteGlobalTag + next.slice(htmlIdx);
      } else {
        next += siteGlobalTag;
      }
    }

    if (needs401) {
      if (parseCredentials(credentials).length > 0) {
        next = wrapWith401Gate(next, credentials);
        protectedCount++;
      } else {
        console.warn(`[GLOBAL] Skipping 401 gate for ${path.relative(rootDir, file)}: PROTECTED_CREDS is not set`);
      }
    }

    fs.writeFileSync(file, next, 'utf8');
    updated++;
  }

  return { updated, protectedCount, skipped };
}

/**
 * Run the full ordered site build: sitemap generation followed by Global Runtime injection & protection.
 * @param {{ rootDir: string, siteUrl?: string, credentials?: string | Array<string | { user: string, pass: string }>, siteGlobalPath?: string }} options
 */
function buildSite({ rootDir, siteUrl = DEFAULT_SITE_URL, credentials, siteGlobalPath }) {
  const sitemap = generateSitemap({ rootDir, siteUrl });
  const inject = injectAndProtect({ rootDir, credentials, siteGlobalPath });
  return { sitemap, inject };
}

/**
 * Audit all HTML files for insecure http:// src assets and inline JS syntax errors.
 * @param {{ rootDir: string }} options
 */
function auditSite({ rootDir }) {
  const htmlFiles = walkHtmlFiles(rootDir);
  const errors = [];

  for (const file of htmlFiles) {
    const rel = path.relative(rootDir, file).replace(/\\/g, '/');
    const html = fs.readFileSync(file, 'utf8');

    const insecure = [...html.matchAll(/src=["']http:\/\/(.*?)["']/gi)];
    if (insecure.length > 0) {
      errors.push({
        file: rel,
        type: 'insecure-asset',
        message: `${rel} contains insecure http:// src`
      });
    }

    const scripts = [...html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi)];
    scripts.forEach((m, idx) => {
      try {
        new vm.Script(m[1], { filename: `${rel}#script${idx}` });
      } catch (err) {
        if (!/Cannot use import statement/.test(err.message)) {
          errors.push({
            file: rel,
            type: 'syntax-error',
            message: `Inline JS syntax error in ${rel}#script${idx}: ${err.message}`
          });
        }
      }
    });
  }

  return { filesScanned: htmlFiles.length, errors };
}

function parseCliArgs(argv) {
  const command = argv[0];
  let rootDir = process.cwd();
  let siteUrl = process.env.SITE_URL || DEFAULT_SITE_URL;

  for (let i = 1; i < argv.length; i++) {
    if (argv[i] === '--root' && argv[i + 1]) {
      rootDir = path.resolve(argv[++i]);
    } else if (argv[i] === '--site-url' && argv[i + 1]) {
      siteUrl = argv[++i];
    }
  }

  return { command, rootDir, siteUrl };
}

if (require.main === module) {
  const { command, rootDir, siteUrl } = parseCliArgs(process.argv.slice(2));
  const credentials = process.env.PROTECTED_CREDS;

  if (command === 'sitemap') {
    const res = generateSitemap({ rootDir, siteUrl });
    console.log(`[SITEMAP] Generated sitemap with ${res.pages.length} URLs.`);
  } else if (command === 'inject') {
    const res = injectAndProtect({ rootDir, credentials });
    console.log(`[GLOBAL] Updated ${res.updated} HTML files (${res.protectedCount} protected, ${res.skipped} skipped).`);
  } else if (command === 'build') {
    const res = buildSite({ rootDir, siteUrl, credentials });
    console.log(`[BUILD] Sitemap: ${res.sitemap.pages.length} URLs; Updated ${res.inject.updated} HTML files (${res.inject.protectedCount} protected).`);
  } else if (command === 'audit') {
    const res = auditSite({ rootDir });
    if (res.errors.length > 0) {
      for (const err of res.errors) console.error(`[FAIL] ${err.message}`);
      process.exit(1);
    }
    console.log(`[AUDIT] Passed (${res.filesScanned} HTML files scanned).`);
  } else {
    console.error('Usage: node scripts/site-build.js <sitemap|inject|build|audit> [--root <dir>] [--site-url <url>]');
    process.exit(1);
  }
}

module.exports = {
  DEFAULT_SITE_URL,
  generateSitemap,
  injectAndProtect,
  buildSite,
  auditSite
};
