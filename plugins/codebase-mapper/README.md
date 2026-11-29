# codebase-mapper

Adapted from [Eigenwise/eigenwise-toolshed](https://github.com/Eigenwise/eigenwise-toolshed) for **Antigravity (`agy`)**.

A map of your codebase stored as plain Markdown files in your repository, kept fresh by git commit counting against each card's `verified-at` SHA.

## Layout (Option A)

```text
AGENTS.md                   includes @[Codebase Map](.agents/codebase-map.md)
.agents/codebase-map.md     the index: what the system is, areas, key flows (<= 40 lines)
.agents/map/<area>.md       one card per area (~2 KB) with `paths:` and `verified-at:` frontmatter
```

## Components

- `plugin.json` — Antigravity plugin manifest.
- `hooks.json` + `hooks/session-start.mjs` — `SessionStart` hook that checks `.agents/map/` and injects a concise notice when any card is stale, has empty globs, or has invalid `./` patterns.
- `scripts/map-status.mjs` — Zero-dependency git staleness checker (JSON output or `--line`).
- `skills/map/SKILL.md` — Creates the initial map and index.
- `skills/refresh/SKILL.md` — Re-derives stale cards from code and updates `verified-at`.

## Usage

```bash
node plugins/codebase-mapper/scripts/map-status.mjs            # JSON
node plugins/codebase-mapper/scripts/map-status.mjs --line     # One-line summary
node plugins/codebase-mapper/scripts/map-status.mjs --root <dir>
```
