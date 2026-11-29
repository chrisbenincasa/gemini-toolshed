# quartermaster

Adapted from [Eigenwise/eigenwise-toolshed](https://github.com/Eigenwise/eigenwise-toolshed) for **Antigravity (`agy`)**.

Watches a project for recurring tool failures, repeated shell commands, and unused skills; drafts bounded, evidence-backed workspace proposals with pre-edit file snapshots and safe rollback; and checks whether applied changes actually helped.

## Architecture

- **`plugin.json`**, **`mcp_config.json`**, **`hooks.json`** — Antigravity plugin manifests at plugin root.
- **`core/`** — Host-agnostic TypeScript domain modules ported from upstream (`proposals`, `proposal-tool`, `store`, `changes`, `rejections`, `detectors`, `evidence`, `evidence-tool`, `events`, `shell-failure`, `sensing`, `impressions`, `standing-due`, `node-fs`).
- **`mcp/server.ts`** -> bundled to `mcp/dist/server.mjs` — Local stdio MCP server exposing `evidence` and `proposal` tools over `@modelcontextprotocol/sdk`.
- **`hooks/`** -> bundled to `hooks/dist/session-start.mjs` & `hooks/dist/post-tool-use.mjs`:
  - `SessionStart`: injects a concise notice when proposals await decision, applied changes are ready for review, or a resupply round is due.
  - `PostToolUse` (scoped to `run_command|run_shell_command|read_file|view_file|write_file|edit_file`): appends compact, secret-free JSONL events (`failure`, `typed`, `skill`, `denial`) to `$PLUGIN_DATA/events/<project-slug>/` (or `.agents/quartermaster/events/`).
- **`scripts/`**:
  - `mine.mjs` — Install-day hindsight mining Antigravity transcripts (`~/.gemini/antigravity*/brain/*/.system_generated/logs/transcript.jsonl`) within an 8 KB prompt-free budget.
  - `inspect-facts.mjs` — Checks `AGENTS.md`/`GEMINI.md` 24 KB cap, 20k-token rules budget, `.agents/skills/*/SKILL.md` frontmatter, and discovered plugins.
- **`skills/`**: `outfit`, `inspect`, `resupply`, `inbox` (replaces Claude Code's TSX pane using `ask_question`), `apply`, `review`, `report`.

## Records Layout

All personal records live in `.agents/quartermaster/` (automatically self-ignored via `.agents/quartermaster/.gitignore`):

```text
.agents/quartermaster/
├── .gitignore
├── proposals/P-XXXX.md
├── changes/C-XXXX/{change.json, prior/*, after/*}
├── rejected.md
└── events/ (fallback when PLUGIN_DATA is unset)
```

## Known Differences vs. Claude Code Quartermaster

- **Approval UI:** Uses `SessionStart` notices + the `inbox` skill (`ask_question`) instead of a live TUI side pane or mid-session toasts.
- **Shell sensing:** Tracks agent shell calls (`run_command` / `run_shell_command`) since human-typed `!` bash-mode events are not exposed as a hook.
- **Permission denials & compactions:** Only approximated when `PostToolUse` surfaces a policy-denial error string; no compaction hook is exposed.
