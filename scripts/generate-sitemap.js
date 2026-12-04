const fs = require('fs');
const path = require('path');

const BASE_URL = process.env.SITE_URL || 'https://notgreg.space';
const ROOT_DIR = path.resolve(__dirname, '..');
const OUTPUT_DIR = path.join(ROOT_DIR, 'sitemap');
const IGNORE_DIRS = new Set([
  '.git',
  '.github',
  'node_modules',
  'sitemap',
  'dist',
  'build',
  'scripts',
  '.site-dist',
  '.vscode'
]);

function getHtmlFiles(dir, fileList = []) {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (!IGNORE_DIRS.has(entry.name)) getHtmlFiles(fullPath, fileList);
    } else if (entry.isFile() && entry.name.endsWith('.html') && entry.name !== 'sitemap.html' && entry.name !== '404.html') {
      fileList.push(fullPath);
    }
  }
  return fileList;
}

function buildSitemap() {
  if (!fs.existsSync(OUTPUT_DIR)) {
    fs.mkdirSync(OUTPUT_DIR, { recursive: true });
  }

  const files = getHtmlFiles(ROOT_DIR);
  const pages = [];
  const rootTree = { _files: [], _dirs: {} };

  for (const filePath of files) {
    const relative = path.relative(ROOT_DIR, filePath).replace(/\\/g, '/');
    let urlPath = relative === 'index.html' ? '/' : '/' + relative.replace(/index\.html$/, '').replace(/\.html$/, '');
    if (urlPath !== '/' && urlPath.endsWith('/')) urlPath = urlPath.slice(0, -1);

    pages.push({
      loc: `${BASE_URL}${urlPath === '/' ? '' : urlPath}`,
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

    current._files.push({
      name: fileName,
      url: urlPath
    });
  }

  // XML Sitemap
  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n` +
    pages.map(p => `  <url><loc>${p.loc}</loc></url>`).join('\n') +
    `\n</urlset>`;
  fs.writeFileSync(path.join(OUTPUT_DIR, 'sitemap.xml'), xml, 'utf8');

  // HTML Sitemap Tree
  function renderTree(node) {
    let output = '';
    for (const dir of Object.keys(node._dirs).sort()) {
      output += `        <details class="tree-dir" open>\n          <summary class="folder">${dir}/</summary>\n          <div class="nested">\n${renderTree(node._dirs[dir])}          </div>\n        </details>\n`;
    }
    for (const file of node._files.sort((a, b) => a.name.localeCompare(b.name))) {
      output += `        <div class="file"><a href="${file.url}">${file.name}</a></div>\n`;
    }
    return output;
  }

  const treeHtml = renderTree(rootTree);
  const html = `<!DOCTYPE html>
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

  fs.writeFileSync(path.join(OUTPUT_DIR, 'index.html'), html, 'utf8');
  fs.writeFileSync(path.join(ROOT_DIR, 'sitemap.html'), html, 'utf8');
  console.log(`[SITEMAP] Generated sitemap with ${pages.length} URLs successfully.`);
}

buildSitemap();
