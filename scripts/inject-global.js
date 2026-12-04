const fs = require('fs');
const path = require('path');
const { walkHtmlFiles } = require('./lib/html-files');
const { isProtectedContent, wrapWith401Gate } = require('./protect-content');

const ROOT_DIR = process.cwd();
const IGNORE_DIRS = ['mc2', 'mods', 'incari'];
const siteGlobalPath = path.join(__dirname, 'site-global.js');

if (!fs.existsSync(siteGlobalPath)) {
  console.error('Missing scripts/site-global.js');
  process.exit(1);
}

const siteGlobalTag = `\n<script>\n${fs.readFileSync(siteGlobalPath, 'utf8')}\n</script>\n`;

let updated = 0;
for (const file of walkHtmlFiles(ROOT_DIR, { ignoreDirs: IGNORE_DIRS })) {
  const baseName = path.basename(file);
  if (baseName.startsWith('google') && baseName.endsWith('.html')) continue;
  const content = fs.readFileSync(file, 'utf8');
  const needs401 = isProtectedContent(content, file, ROOT_DIR);
  if ((content.includes('__ENCRYPTED_PAYLOAD__') || content.includes('__NG_GLOBAL_LOADED__')) && !needs401) continue;

  let next = content;
  if (!next.includes('__NG_GLOBAL_LOADED__')) {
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
    if (process.env.PROTECTED_CREDS && process.env.PROTECTED_CREDS.trim()) {
      next = wrapWith401Gate(next);
    } else {
      console.warn(`[GLOBAL] Skipping 401 gate for ${path.relative(ROOT_DIR, file)}: PROTECTED_CREDS is not set`);
    }
  }
  fs.writeFileSync(file, next, 'utf8');
  updated++;
}

console.log(`[GLOBAL] Injected site-global.js into ${updated} HTML files.`);
