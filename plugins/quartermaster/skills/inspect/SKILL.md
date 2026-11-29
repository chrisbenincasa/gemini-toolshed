---
name: inspect
description: Read-only health check of installed Antigravity plugins, rules, skills, hooks, and MCP tools. Use when something seems not to work or before trusting a workspace setup.
---

# Inspect

Prove each workspace customization and Toolshed capability is installed, loaded in this session, and exercised. Installed alone proves nothing. This skill changes nothing: no installs, no edits. Every line you report is one observed fact plus the one next move.

## 1. Inspect rules, skills, and plugins

Run the inspection script (located two directories up from this `SKILL.md` file):

```bash
node "<plugin-root>/scripts/inspect-facts.mjs" all --project "<project-root>"
```

Check:
- **Rules budget:** Each rule file (`AGENTS.md`, `GEMINI.md`, `.agents/rules/*.md`) must stay under Antigravity's 24 KB per-file cap, and aggregate rules should stay well within the 20,000-token rules budget.
- **Skills frontmatter:** Every `.agents/skills/<name>/SKILL.md` must have valid YAML frontmatter with `name` and `description`.
- **Plugins (three rungs):**
  - **Installed:** discovered in `.agents/plugins/` or `~/.gemini/config/plugins/` (or declared in `plugins.json`) and enabled.
  - **Loaded:** this session sees its skills in the available skills list and its MCP tools (e.g., Quartermaster `evidence` and `proposal`).
  - **Exercised:** call the Quartermaster MCP `evidence` tool to see which skills ran recently. If the `evidence` tool is not loaded, say exercised is unknown — never guess.

## 2. Check hooks and MCP wiring

- Verify plugin roots contain `hooks.json` and `mcp_config.json` directly at the plugin root (not nested in subdirectories).
- For `quartermaster`, verify `mcp/dist/server.mjs`, `hooks/dist/session-start.mjs`, and `hooks/dist/post-tool-use.mjs` exist on disk.
- For `codebase-mapper`, if `.agents/map/` exists, note whether any cards are stale.

## 3. Report

One line per finding, grouped by **Plugins**, **Rules & Skills**, and **Hooks & MCP**. Each line names the fact and the next move:

- `quartermaster: loaded, MCP server connected, 2 proposals waiting -> run the inbox skill.`
- `AGENTS.md: 28,400 bytes (over Antigravity's 24 KB cap) -> trim or move runbooks into .agents/skills/.`
- `my-skill: missing description in SKILL.md frontmatter -> add description so Antigravity can discover it.`

End with what is healthy in one line. Never make edits from `inspect`; route fixes through `resupply` or `inbox`.
