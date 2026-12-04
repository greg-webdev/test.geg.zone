const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { execFileSync } = require('child_process');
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

const DEV_PATHS_TO_CLEAN = [
  '.git',
  '.github',
  '.agents',
  'scripts',
  'tests',
  'docs',
  'AGENTS.md',
  'GLOSSARY.md',
  'mise.toml',
  'mc2/incari/proxchat-server',
  'skills-lock.json'
];

const DEV_FILE_PATTERNS = [
  /\.(py|ts|tsx|jsx|sh|bat|ps1|map|pem|key|crt|rules)$/i,
  /^package.*\.json$/i,
  /^tsconfig\.json$/i
];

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
  const CHEVRON_SVG = '<svg class="fs-chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 18 6-6-6-6"/></svg>';
  const FOLDER_SVG = '<svg class="fs-folder-icon" viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z"/></svg>';
  const FILE_SVG = '<svg class="fs-file-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/></svg>';

  function renderTree(node) {
    let output = '';
    for (const dir of Object.keys(node._dirs).sort()) {
      const sub = node._dirs[dir];
      const hasChildren = Object.keys(sub._dirs).length > 0 || sub._files.length > 0;
      const dirIndex = sub._files.find((f) => f.name === 'index');
      const folderLabel = dirIndex
        ? `<a class="fs-link fs-folder-link" href="${escapeMarkup(dirIndex.url)}">${escapeMarkup(dir)}/</a>`
        : `<button type="button" class="fs-folder-btn">${escapeMarkup(dir)}/</button>`;

      output += `        <li class="fs-item fs-open" data-fs-dir>\n`;
      output += `          <span class="fs-row">\n`;
      if (hasChildren) {
        output += `            <button type="button" class="fs-toggle" aria-label="Toggle ${escapeMarkup(dir)}" aria-expanded="true">${CHEVRON_SVG}</button>\n`;
      }
      output += `            ${FOLDER_SVG.replace('class="fs-folder-icon"', `class="fs-folder-icon${hasChildren ? '' : ' fs-indent'}"`)}\n`;
      output += `            ${folderLabel}\n`;
      output += `          </span>\n`;
      if (hasChildren) {
        output += `          <div class="fs-children-wrap">\n            <ul class="fs-children">\n${renderTree(sub)}            </ul>\n          </div>\n`;
      }
      output += `        </li>\n`;
    }
    for (const file of node._files.sort((a, b) => a.name.localeCompare(b.name))) {
      output += `        <li class="fs-item">\n`;
      output += `          <a class="fs-row fs-file-link" href="${escapeMarkup(file.url)}">\n`;
      output += `            ${FILE_SVG}\n`;
      output += `            <span>${escapeMarkup(file.name)}</span>\n`;
      output += `          </a>\n`;
      output += `        </li>\n`;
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
    body { min-height: 100%; overflow-y: auto; -webkit-overflow-scrolling: touch; margin: 0; padding: 40px 24px; background: #000; color: #777; font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace; font-size: 13px; line-height: 1.7; }
    ::-webkit-scrollbar { width: 8px; height: 8px; }
    ::-webkit-scrollbar-track { background: transparent; }
    ::-webkit-scrollbar-thumb { background: #262626; border-radius: 4px; }
    ::-webkit-scrollbar-thumb:hover { background: #404040; }
    .wrap { max-width: 460px; margin: 0 auto; }
    .title-row { display: flex; align-items: center; justify-content: space-between; margin-bottom: 20px; }
    .title { color: #fff; font-weight: 600; letter-spacing: 0.05em; margin: 0; }
    .tree-ctrls { display: flex; gap: 8px; font-size: 11px; }
    .tree-ctrls button { background: #111; border: 1px solid #262626; color: #888; border-radius: 4px; padding: 2px 8px; cursor: pointer; font-family: inherit; font-size: 11px; transition: all 0.15s ease; }
    .tree-ctrls button:hover { color: #fff; border-color: #555; background: #1a1a1a; }

    .fs-tree, .fs-children { list-style: none; margin: 0; padding: 0; }
    .fs-children { padding-left: 22px; border-left: 1px solid #1a1a1a; margin-left: 7px; }
    .fs-item { margin: 1px 0; }
    .fs-row { display: flex; align-items: center; gap: 6px; padding: 4px 4px; border-radius: 4px; color: #999; text-decoration: none; transition: background-color 0.15s ease, color 0.15s ease; }
    .fs-row:hover { background-color: rgba(255, 255, 255, 0.04); color: #fff; }
    .fs-toggle { display: inline-flex; align-items: center; justify-content: center; background: none; border: none; padding: 4px; margin: -4px; color: #666; cursor: pointer; }
    .fs-toggle:hover { color: #fff; }
    .fs-chevron { width: 15px; height: 15px; transition: transform 0.36s cubic-bezier(0.22, 1, 0.36, 1); }
    .fs-item.fs-open > .fs-row .fs-chevron { transform: rotate(90deg); }
    .fs-folder-icon { width: 17px; height: 17px; flex-shrink: 0; color: #0ea5e9; }
    .fs-file-icon { width: 16px; height: 16px; flex-shrink: 0; margin-left: 21px; color: #666; transition: color 0.15s ease; }
    .fs-file-link:hover .fs-file-icon { color: #ccc; }
    .fs-indent { margin-left: 21px; }
    .fs-link, .fs-folder-btn { color: inherit; text-decoration: none; font: inherit; background: none; border: none; padding: 0; cursor: pointer; text-align: left; }
    .fs-link:hover, .fs-folder-btn:hover { color: #fff; }

    .fs-children-wrap {
      display: grid;
      grid-template-rows: 0fr;
      transition: grid-template-rows 0.38s cubic-bezier(0.22, 1, 0.36, 1);
    }
    .fs-item.fs-open > .fs-children-wrap {
      grid-template-rows: 1fr;
    }
    .fs-children-wrap > .fs-children {
      overflow: hidden;
    }

    .meta { margin-top: 32px; border-top: 1px solid #1a1a1a; padding-top: 12px; font-size: 12px; }
    .meta a { color: #444; text-decoration: none; }
    .meta a:hover { color: #888; }
    @media (max-width: 768px), (pointer: coarse) {
      body { padding: 24px 18px; font-size: 15px; line-height: 2.0; }
      .wrap { max-width: 100%; }
      .title-row { margin-bottom: 16px; }
      .title { font-size: 17px; }
      .fs-row { min-height: 38px; padding: 6px; }
      .fs-children { padding-left: 16px; margin-left: 6px; }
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
    <ul class="fs-tree">
${treeHtml}    </ul>
    <div class="meta">
      <a href="/sitemap/sitemap.xml">xml</a>
    </div>
  </div>
  <script>
    (function() {
      function setOpen(item, open) {
        item.classList.toggle("fs-open", open);
        const btn = item.querySelector(":scope > .fs-row > .fs-toggle");
        if (btn) btn.setAttribute("aria-expanded", open ? "true" : "false");
      }

      document.querySelectorAll("[data-fs-dir]").forEach(function(item) {
        const toggleBtn = item.querySelector(":scope > .fs-row > .fs-toggle");
        const folderBtn = item.querySelector(":scope > .fs-row > .fs-folder-btn");
        if (toggleBtn) {
          toggleBtn.addEventListener("click", function(e) {
            e.stopPropagation();
            setOpen(item, !item.classList.contains("fs-open"));
          });
        }
        if (folderBtn) {
          folderBtn.addEventListener("click", function() {
            setOpen(item, !item.classList.contains("fs-open"));
          });
        }
      });

      if (window.innerWidth <= 768) {
        document.querySelectorAll("[data-fs-dir]").forEach(function(dir, idx) {
          if (idx > 0) setOpen(dir, false);
        });
      }

      document.getElementById("expand-all")?.addEventListener("click", function() {
        document.querySelectorAll("[data-fs-dir]").forEach(function(d) { setOpen(d, true); });
      });
      document.getElementById("collapse-all")?.addEventListener("click", function() {
        document.querySelectorAll("[data-fs-dir]").forEach(function(d) { setOpen(d, false); });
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
 * Compute directory size recursively in bytes using Node stdlib (cross-platform).
 */
function getDirectorySizeBytes(dirPath) {
  let total = 0;
  for (const entry of fs.readdirSync(dirPath, { withFileTypes: true })) {
    const fullPath = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      total += getDirectorySizeBytes(fullPath);
    } else if (entry.isFile()) {
      try {
        total += fs.statSync(fullPath).size;
      } catch (_) {}
    }
  }
  return total;
}

/**
 * Default git/filesystem stats adapter for aboutrepo generation.
 */
function collectRepoStats(rootDir) {
  const totalCommits = Number(
    execFileSync('git', ['rev-list', '--count', 'HEAD'], { cwd: rootDir, encoding: 'utf8' }).trim()
  );
  const lastCommitTs = Number(
    execFileSync('git', ['log', '-1', '--format=%ct'], { cwd: rootDir, encoding: 'utf8' }).trim()
  );
  const nowTs = Math.floor(Date.now() / 1000);
  const daysSinceLastCommit = Math.max(0, Math.floor((nowTs - lastCommitTs) / 86400));
  const repoSizeGb = (getDirectorySizeBytes(rootDir) / (1024 * 1024 * 1024)).toFixed(4);
  return { totalCommits, repoSizeGb, daysSinceLastCommit };
}

/**
 * Generate aboutrepo/index.html using injectable or default git/repo metrics.
 * @param {{ rootDir: string, gitStats?: { totalCommits: number, repoSizeGb: string, daysSinceLastCommit: number } | ((rootDir: string) => { totalCommits: number, repoSizeGb: string, daysSinceLastCommit: number }) }} options
 */
function generateAboutRepo({ rootDir, gitStats } = {}) {
  const stats = typeof gitStats === 'function'
    ? gitStats(rootDir)
    : (gitStats || collectRepoStats(rootDir));

  const outputDir = path.join(rootDir, 'aboutrepo');
  fs.mkdirSync(outputDir, { recursive: true });
  const htmlPath = path.join(outputDir, 'index.html');

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Repository Metrics</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      background-color: #121212;
      color: #e0e0e0;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
      min-height: 100vh;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 24px;
    }
    .container {
      width: 100%;
      max-width: 440px;
      background-color: #1a1a1a;
      border: 1px solid #282828;
      border-radius: 4px;
      padding: 24px;
    }
    h1 {
      font-size: 1rem;
      font-weight: 600;
      color: #a0a0a0;
      letter-spacing: 0.05em;
      text-transform: uppercase;
      margin-bottom: 20px;
      border-bottom: 1px solid #282828;
      padding-bottom: 10px;
    }
    .metric-row {
      display: flex;
      justify-content: space-between;
      align-items: baseline;
      padding: 10px 0;
      border-bottom: 1px solid #222222;
    }
    .label { font-size: 0.875rem; color: #7a7a7a; }
    .value { font-size: 0.95rem; color: #ffffff; font-variant-numeric: tabular-nums; }
    .unit { font-size: 0.8rem; color: #7a7a7a; margin-left: 2px; }
    .footer { margin-top: 20px; text-align: right; }
    a.text-btn {
      color: #707070;
      text-decoration: none;
      font-size: 0.8rem;
      background: none;
      border: none;
      cursor: pointer;
      transition: color 0.15s ease;
    }
    a.text-btn:hover { color: #ffffff; }
  </style>
</head>
<body>
  <div class="container">
    <h1>Repository Stats</h1>
    <div class="metric-row">
      <span class="label">Total Commits</span>
      <span class="value">${escapeMarkup(stats.totalCommits)}</span>
    </div>
    <div class="metric-row">
      <span class="label">Repository Size</span>
      <span class="value">${escapeMarkup(stats.repoSizeGb)}<span class="unit">GB</span></span>
    </div>
    <div class="metric-row">
      <span class="label">Last Commit</span>
      <span class="value">${escapeMarkup(stats.daysSinceLastCommit)}<span class="unit">days ago</span></span>
    </div>
    <div class="footer">
      <a href="/" class="text-btn">Return home</a>
    </div>
  </div>
</body>
</html>
`;

  fs.writeFileSync(htmlPath, html, 'utf8');
  return { htmlPath, stats };
}

/**
 * Strip repository-only and dev files from a built dist directory (cross-platform).
 * Must run last in the pipeline because it removes scripts/.
 * @param {{ rootDir: string }} options
 */
function cleanDist({ rootDir }) {
  const removedPaths = [];
  const removedFiles = [];

  for (const rel of DEV_PATHS_TO_CLEAN) {
    const target = path.join(rootDir, rel);
    if (fs.existsSync(target)) {
      fs.rmSync(target, { recursive: true, force: true });
      removedPaths.push(rel);
    }
  }

  function sweep(dir) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        sweep(fullPath);
      } else if (entry.isFile() && DEV_FILE_PATTERNS.some((re) => re.test(entry.name))) {
        fs.rmSync(fullPath, { force: true });
        removedFiles.push(path.relative(rootDir, fullPath).replace(/\\/g, '/'));
      }
    }
  }

  sweep(rootDir);
  return { removedPaths, removedFiles };
}

/**
 * Run the full ordered site build:
 *   1. sitemap
 *   2. optional aboutrepo
 *   3. Global Runtime injection & Protected Page encryption
 *   4. optional dist cleanup (last, since it removes scripts/)
 */
function buildSite({
  rootDir,
  siteUrl = DEFAULT_SITE_URL,
  credentials,
  siteGlobalPath,
  includeAboutRepo = false,
  gitStats,
  clean = false
}) {
  const sitemap = generateSitemap({ rootDir, siteUrl });
  const aboutRepo = includeAboutRepo ? generateAboutRepo({ rootDir, gitStats }) : null;
  const inject = injectAndProtect({ rootDir, credentials, siteGlobalPath });
  const cleaned = clean ? cleanDist({ rootDir }) : null;
  return { sitemap, aboutRepo, inject, cleaned };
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
  let includeAboutRepo = false;
  let clean = false;

  for (let i = 1; i < argv.length; i++) {
    if (argv[i] === '--root' && argv[i + 1]) {
      rootDir = path.resolve(argv[++i]);
    } else if (argv[i] === '--site-url' && argv[i + 1]) {
      siteUrl = argv[++i];
    } else if (argv[i] === '--aboutrepo') {
      includeAboutRepo = true;
    } else if (argv[i] === '--clean') {
      clean = true;
    }
  }

  return { command, rootDir, siteUrl, includeAboutRepo, clean };
}

if (require.main === module) {
  const { command, rootDir, siteUrl, includeAboutRepo, clean } = parseCliArgs(process.argv.slice(2));
  const credentials = process.env.PROTECTED_CREDS;

  if (command === 'sitemap') {
    const res = generateSitemap({ rootDir, siteUrl });
    console.log(`[SITEMAP] Generated sitemap with ${res.pages.length} URLs.`);
  } else if (command === 'aboutrepo') {
    const res = generateAboutRepo({ rootDir });
    console.log(`[ABOUTREPO] Generated ${res.htmlPath} (${res.stats.totalCommits} commits, ${res.stats.repoSizeGb} GB).`);
  } else if (command === 'inject') {
    const res = injectAndProtect({ rootDir, credentials });
    console.log(`[GLOBAL] Updated ${res.updated} HTML files (${res.protectedCount} protected, ${res.skipped} skipped).`);
  } else if (command === 'clean') {
    const res = cleanDist({ rootDir });
    console.log(`[CLEAN] Removed ${res.removedPaths.length} dev paths and ${res.removedFiles.length} dev files.`);
  } else if (command === 'build') {
    const res = buildSite({ rootDir, siteUrl, credentials, includeAboutRepo, clean });
    console.log(`[BUILD] Sitemap: ${res.sitemap.pages.length} URLs; Updated ${res.inject.updated} HTML files (${res.inject.protectedCount} protected).`);
  } else if (command === 'audit') {
    const res = auditSite({ rootDir });
    if (res.errors.length > 0) {
      for (const err of res.errors) console.error(`[FAIL] ${err.message}`);
      process.exit(1);
    }
    console.log(`[AUDIT] Passed (${res.filesScanned} HTML files scanned).`);
  } else {
    console.error('Usage: node scripts/site-build.js <sitemap|aboutrepo|inject|clean|build|audit> [--root <dir>] [--site-url <url>] [--aboutrepo] [--clean]');
    process.exit(1);
  }
}

module.exports = {
  DEFAULT_SITE_URL,
  DEV_PATHS_TO_CLEAN,
  generateSitemap,
  generateAboutRepo,
  injectAndProtect,
  cleanDist,
  buildSite,
  auditSite
};
