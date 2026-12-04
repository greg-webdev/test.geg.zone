# AGENTS.md

## Domain & decisions
- Read [GLOSSARY.md](GLOSSARY.md) when naming modules, seams, or site concepts.
- Check [docs/adr/](docs/adr/) before introducing a bundler, TypeScript, CSS extraction, or new dev-tooling dependencies.

## Environment & verification
- Contributors use both macOS and Windows with different local toolsets (no `mise` or `node_modules` required). Keep developer-run scripts and test commands on Node.js standard libraries; GitHub Actions deploy workflows may use whatever Linux/CI tooling they need.
- Run the test suite before finishing changes: `node --test tests/*.test.js`

## Build & deploy invariants
- **Pipeline order**: generate sitemap and `aboutrepo` before running `scripts/site-build.js inject`; inject the Global Runtime before encrypting Protected Pages; run dist cleanup last (it removes `scripts/`).
- **Protected Pages**: opt in with the `// protected-content` marker. Credentials come from `PROTECTED_CREDS` (never committed). Keep Protected Pages out of `sitemap.xml` and `sitemap.html`.
- **Single-file tools**: standalone pages (`urler.html`, `color/`, `favicone/`, `404.html`) stay self-contained HTML with HTTPS-only `src=` assets and valid inline JS syntax.

## Interaction
- During grilling or interview sessions (`/grill-me`, `/grill-with-docs`, `grilling`, and skills that invoke it), ask frontier questions through the interactive question UI tool (e.g. `ask_question`) whenever one is available, putting the recommended option first; use the skill's markdown format only when no question UI tool exists.
