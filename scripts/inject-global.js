const fs = require('fs');
const path = require('path');
const { isProtectedContent, wrapWith401Gate } = require('./protect-content');

const ROOT_DIR = process.cwd();
const IGNORE_DIRS = new Set(['.git', '.github', 'node_modules', '.vscode', 'scripts', 'mc2', 'mods', 'incari']);
const siteGlobalPath = path.join(__dirname, 'site-global.js');

if (!fs.existsSync(siteGlobalPath)) {
  console.error('Missing scripts/site-global.js');
  process.exit(1);
}

const siteGlobalTag = `\n<script>\n${fs.readFileSync(siteGlobalPath, 'utf8')}\n</script>\n`;

function walk(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (!IGNORE_DIRS.has(entry.name)) walk(path.join(dir, entry.name), out);
    } else if (entry.isFile() && entry.name.toLowerCase().endsWith('.html')) {
      out.push(path.join(dir, entry.name));
    }
  }
  return out;
}

let updated = 0;
for (const file of walk(ROOT_DIR)) {
  const baseName = path.basename(file);
  if (baseName.startsWith('google') && baseName.endsWith('.html')) continue;
  const content = fs.readFileSync(file, 'utf8');
  const needs401 = isProtectedContent(content, file, ROOT_DIR);
  // Skip already-encrypted vault shells or files that already have the global script (unless they need 401 wrapping)
  if ((content.includes('__ENCRYPTED_PAYLOAD__') || content.includes('__NG_GLOBAL_LOADED__')) && !needs401) continue;

  let next = content;
  if (!next.includes('__NG_GLOBAL_LOADED__')) {
    if (next.includes('</body>')) {
      next = next.replace('</body>', siteGlobalTag + '</body>');
    } else if (next.includes('</html>')) {
      next = next.replace('</html>', siteGlobalTag + '</html>');
    } else {
      next += siteGlobalTag;
    }
  }
  if (needs401) {
    next = wrapWith401Gate(next);
  }
  fs.writeFileSync(file, next, 'utf8');
  updated++;
}

console.log(`[GLOBAL] Injected site-global.js into ${updated} unencrypted HTML files.`);
