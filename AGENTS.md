# AGENTS.md

## Domain & decisions
- Read [GLOSSARY.md](GLOSSARY.md) when naming modules, seams, or site concepts.
- Check [docs/adr/](docs/adr/) before introducing a bundler, TypeScript, CSS extraction, or new dev-tooling dependencies.

## Environment & verification
- Contributors use both macOS and Windows with different local toolsets (no `mise` or `node_modules` required). Keep developer-run scripts and test commands on Node.js standard libraries; GitHub Actions deploy workflows may use whatever Linux/CI tooling they need.
- Run the test suite before finishing changes: `node --test tests/*.test.js`
- Preview the built site locally (including Protected Pages & Access Gates) without mutating source files: `node tools/preview.js [--port 8000]` (builds into `.site-dist/`, uses `PROTECTED_CREDS` or `VALID_CREDS` fallback)

## Build & deploy invariants
- **Pipeline order**: run `scripts/site-build.js` in order — generate `sitemap` and `aboutrepo` before `inject`; inject the Global Runtime before encrypting Protected Pages; run `clean` last (it removes `scripts/`).
- **Protected Pages**: opt in with the `// protected-content` marker or place files under `encrypted/`. Credentials come from `PROTECTED_CREDS` (or fallback defaults in `scripts/protect-content.js`). Keep Protected Pages out of `sitemap.xml` and `sitemap.html`.
- **Single-file tools**: standalone pages (`urler.html`, `color/`, `favicone/`) stay self-contained HTML with HTTPS-only `src=` assets and valid inline JS syntax. Shared UI (`404.html` and the Access Gate Error Screen) and oversized pages (`index.html`) may use native CSS/ESM assets per ADR-0001.

## Interaction
- During grilling or interview sessions (`/grill-me`, `/grill-with-docs`, `grilling`, and skills that invoke it), ask frontier questions through the interactive question UI tool (e.g. `ask_question`) whenever one is available, putting the recommended option first; use the skill's markdown format only when no question UI tool exists.
