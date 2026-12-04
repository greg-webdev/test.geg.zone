#!/usr/bin/env bash
set -euo pipefail

TARGET_DIR="${1:-.}"

rm -rf \
  "$TARGET_DIR/.git" \
  "$TARGET_DIR/.github" \
  "$TARGET_DIR/.agents" \
  "$TARGET_DIR/scripts" \
  "$TARGET_DIR/tests" \
  "$TARGET_DIR/docs" \
  "$TARGET_DIR/AGENTS.md" \
  "$TARGET_DIR/GLOSSARY.md" \
  "$TARGET_DIR/mise.toml" \
  "$TARGET_DIR/mc2/incari/proxchat-server" \
  "$TARGET_DIR/skills-lock.json"

find "$TARGET_DIR" -type f \( \
  -name '*.py' -o -name '*.ts' -o -name '*.tsx' -o -name '*.jsx' \
  -o -name '*.sh' -o -name '*.bat' -o -name '*.ps1' -o -name '*.map' \
  -o -name '*.pem' -o -name '*.key' -o -name '*.crt' -o -name '*.rules' \
  -o -name 'package*.json' -o -name 'tsconfig.json' \
\) -delete
