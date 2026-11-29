# gemini-toolshed

Antigravity (`agy`) adaptation of the MIT-licensed [Eigenwise/eigenwise-toolshed](https://github.com/Eigenwise/eigenwise-toolshed) plugins.

## Included Plugins

1. **[`plugins/codebase-mapper`](./plugins/codebase-mapper/README.md)** — `AGENTS.md`-indexed codebase map with per-area cards in `.agents/map/<area>.md`, git commit-based staleness detection (`scripts/map-status.mjs`), a `SessionStart` staleness notice hook, and `map` / `refresh` skills.
2. **[`plugins/quartermaster`](./plugins/quartermaster/README.md)** — Evidence-backed workspace improvement loop: passive `PostToolUse` sensing, `SessionStart` reminders, a bundled stdio MCP server (`evidence` + `proposal` with snapshot-based rollback), Antigravity transcript hindsight (`scripts/mine.mjs`), config inspection (`scripts/inspect-facts.mjs`), and 7 skills (`outfit`, `inspect`, `resupply`, `inbox`, `apply`, `review`, `report`).

## Development

Requires **Node >= 22.6** and `git`.

```bash
npm install
npm run check   # typecheck + esbuild bundles + full unit & integration test suite
```

### Build outputs

`npm run build` bundles Quartermaster's MCP server and hooks into single self-contained ESM files with zero runtime dependencies at install time:

- `plugins/quartermaster/mcp/dist/server.mjs`
- `plugins/quartermaster/hooks/dist/session-start.mjs`
- `plugins/quartermaster/hooks/dist/post-tool-use.mjs`

## Installing in Antigravity

### Option 1: Register globally via `~/.gemini/config/plugins.json`

Add entries pointing to the plugin directories in this repo (or symlink them into `~/.gemini/config/plugins/`):

```bash
ln -s /path/to/gemini-toolshed/plugins/codebase-mapper ~/.gemini/config/plugins/codebase-mapper
ln -s /path/to/gemini-toolshed/plugins/quartermaster ~/.gemini/config/plugins/quartermaster
```

### Option 2: Per-workspace installation

Copy or symlink either plugin into `<project>/.agents/plugins/`.

## License

MIT — see [LICENSE](./LICENSE). Adapted from [Eigenwise/eigenwise-toolshed](https://github.com/Eigenwise/eigenwise-toolshed) (Copyright (c) 2026 Eigenwise).
