const fs = require('fs');
const path = require('path');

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
  return out;
}

module.exports = {
  DEFAULT_IGNORE_DIRS,
  walkHtmlFiles
};
