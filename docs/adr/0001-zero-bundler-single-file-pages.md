# Zero-bundler single-file HTML pages

`geg.zone` publishes static HTML pages directly to GitHub Pages with no `package.json`, no bundler, and no TypeScript compile step. Standalone tools keep their HTML, CSS, and JS in one file so each page works independently without maintaining a frontend toolchain.

## Considered Options

- **TypeScript + Vite/esbuild**: rejected because the build scripts are small (~1.5k lines) and adding a compile/bundle step creates toolchain and cross-platform maintenance overhead for little gain.
- **Extracting shared CSS/JS across all pages**: rejected because most utilities do not share a design system and splitting them hurts locality without adding leverage.

## Consequences

- Build and test scripts use Node.js standard libraries directly.
- Splitting CSS or JS out of an HTML file is reserved for oversized monoliths (such as `index.html`) or genuinely shared UI (such as the 404/Access Gate styling).
