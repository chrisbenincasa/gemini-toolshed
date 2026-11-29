---
name: outfit
description: Transform this project into a working Antigravity workspace, new or existing. Checks what is already there, recommends plugins, rules, and maps that fit, and records every approved change with rollback. Use for workspace setup or project bootstrap.
---

# Outfit

Transform this project into a working Antigravity setup, empty or years old. Check first, then ask only what you could not find out. Every write is a proposal the human approves, recorded as a change with its prior bytes, so any of it can be undone.

## 1. Explore before asking

Without the human:

- Read the project root: its manifests (`package.json`, `pyproject.toml`, `Cargo.toml`, etc.), `AGENTS.md`, `GEMINI.md`, `.agents/`, the test and build commands. An existing `.agents/` folder gets added to, never overwritten.
- Look for written coding guidelines: `AGENTS.md`, `GEMINI.md`, `.agents/rules/`, a contributing or style page, linter and formatter config.
- Decide: real codebase or not (a notes vault skips the map), solo or team (git authors, committed `.agents/` files).
- An empty folder is a new project. Ask what it is for. Rules and the map wait until there is code. If there is no `.git/` yet, offer `git init` before writing records.
- Mine past Antigravity transcripts (script located two directories up from this `SKILL.md` file):

  ```bash
  node "<plugin-root>/scripts/mine.mjs" "<project-root>"
  ```

  `humanSessions: 0` means no history yet.
- Inspect current rules, skills, and plugins:

  ```bash
  node "<plugin-root>/scripts/inspect-facts.mjs" all --project "<project-root>"
  ```

Follow `references/existing-project.md` whenever the project already has a team, rules, or tools.

## 2. Present what you found

A few lines: what the project is, what it has, and what that settled.

## 3. One section at a time

Follow `references/grilling.md`. Skip what exploration settled.

**Plugins.** Recommend only what fits; leave installed ones alone.

- `codebase-mapper`: an `AGENTS.md`-indexed codebase map with per-area cards in `.agents/map/` and git-based staleness notices. Fits any real codebase.
- `quartermaster`: already installed if you are running this skill.

Install or register plugins via `agy plugin` or `.agents/plugins.json` (workspace) / `~/.gemini/config/plugins.json` (personal) depending on solo vs. team scope (`references/existing-project.md`).

**Rules and skills.** Propose an addition to `AGENTS.md` (or a skill in `.agents/skills/<name>/SKILL.md`) only for a convention the code or history actually shows. Derive it from this project, never from a template. Keep `AGENTS.md` well under Antigravity's 24 KB per-file cap and 20,000-token aggregate rules budget; put multi-step workflows in progressive-disclosure skills instead of always-on rules.

Written guidelines found: say so in one line and offer nothing. None found: offer one item, writing them down from what the code already does (naming, error handling, test layout, build/test commands) as short checkable sentences, nothing the code does not do. Show the draft first.

**Permission allow rules (if configuring command approvals).** Only for a command the history shows used repeatedly and never denied. Never propose an auto-allow rule that:

- runs arbitrary code: an interpreter or wrapper anywhere in it (`node`, `python`, `bash`, `sh`, `pwsh`, `powershell`, `cmd`, `npx`, `uvx`, `env`, `sudo`, `xargs`, `eval`, `exec`, `ssh`, `source`, `nohup`, `timeout`, `watch` and kin)
- is a bare executable (`curl`) or a bare multi-purpose tool (`git`, `docker`, `npm`, `gh`, `kubectl`, `cargo`, `dotnet`, `terraform`, `aws`)
- covers a destructive sibling: `git push`, `reset`, `clean`, `branch`, `rm`, `checkout` or `restore`, any `docker`, `podman` or `kubectl` subcommand, `npm publish`, `unpublish` or `version`
- comes from a command that was ever destructive, even once (`rm`, `del`, `Remove-Item`, `kill`, `drop`, `truncate`, `--force`, `reset --hard`, `find -delete`)
- starts with a shell keyword (`for`, `while`, `if`, `case`, `function`) or `(` or `{`
- was cut from a compound command (`;`, `&`, `|`, `<`, `>`, a newline, a trailing backslash)
- has a variable, a command substitution (`$(`, `${`, a backtick) or a glob in its argument
- names a path-invoked or quoted executable, a plugin cache path or a session scratchpad
- keeps a second word that is a file, path or generated id instead of a subcommand

When nothing passes, say so.

**Codebase map.** For a real codebase with `codebase-mapper` installed, offer to build the map with its `map` skill.

## 4. Write, one approved item at a time

For each approved item, through the Quartermaster MCP `proposal` tool:

1. `operation: "create"` with `kind` (`plugin`, `rule`, `skill`, `permission`, `setting`, `script`, or `docs`), `target`, `evidence` (fingerprints), `expect`, `baseline`, and a `body` holding the exact diff or command and the rollback.
2. `operation: "decide"`, `decision: "approve"`, because the human just said yes to it here.
3. `operation: "record-change"` with `id` and `files` (every file the change touches), BEFORE writing.
4. Make exactly that change, then `operation: "update"` with `status: "applied"`, and run its check.

Nothing is written into the home directory unless the human asks by name.

## 5. Verify

Confirm every file written is present, `inspect-facts.mjs` shows healthy rules/skills/plugins with no budget overruns, and any promised check passes. Report what you confirmed and what you could not.
