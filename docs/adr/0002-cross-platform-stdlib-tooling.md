# Cross-platform stdlib tooling for local development

Contributors work across macOS and Windows with different local toolsets, and version managers like `mise` are not installed on every machine. Local commands, tests, and developer-run scripts rely only on standard `node` (`node:test`) with no `node_modules` or `mise` requirement.

## Considered Options

- **`mise` tasks or Unix-only local wrappers**: rejected because they break or require extra setup for Windows contributors.

## Consequences

- Local verification uses `node --test tests/*.test.js` directly.
- GitHub Actions workflows run on Linux (`ubuntu-latest`) and are free to use whatever CI/shell tooling they need, though the build pipeline itself runs via `node scripts/site-build.js`.
