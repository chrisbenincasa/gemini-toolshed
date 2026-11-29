---
name: resupply
description: Run a Quartermaster resupply round to draft at most three evidence-backed workspace proposals. Use when asked what would make work easier, after a SessionStart resupply notice, or for one named candidate fingerprint.
---

# Resupply

Find what this workspace is short of and draft at most three proposals for it. Proposals wait in `.agents/quartermaster/proposals/` for the `inbox` skill. Nothing is applied here: the human approves in `inbox`, and the `apply` skill makes the change.

Quartermaster notifies at session start once 15 sessions across 7 days and 30 snags have piled up since the last round and an open candidate has no proposal yet.

If a specific candidate fingerprint was requested, work on that candidate only.

## 1. Read the evidence

Call the Quartermaster MCP `evidence` tool. It returns the candidates (each with a fingerprint and a plain sentence), skills exercised, shell command prefixes, failures, and denials. Rejected candidates are already excluded. Then call `proposal` with `operation: "list"` to see what is already proposed.

If the MCP tools are unavailable, say so in one line, then fall back to hindsight:
```bash
node "<plugin-root>/scripts/mine.mjs" "<project-root>"
```
and read `.agents/quartermaster/proposals/` and `.agents/quartermaster/rejected.md` directly.

Drop every candidate that already has an active proposal, and anything in `rejected.md`. A rejection is the human's no and is never proposed again. A proposal in status `handled` keeps its candidate off the list for 30 days after the day it was answered, and after that may be proposed again if evidence keeps piling up.

## 2. Look for what should already cover it

For each remaining candidate, before inventing anything new, search for an existing skill, rule, script or plugin that should have handled it: `.agents/skills/`, `AGENTS.md`, `GEMINI.md`, `.agents/map/`, `package.json` scripts or `Makefile`, installed plugins, and earlier changes in `.agents/quartermaster/changes/`.

When one exists, propose improving it (a sharper `SKILL.md` description, a clearer rule in `AGENTS.md`, or a script flag). A capability that exists but never fires is the problem to fix; adding a duplicate beside it makes things worse.

When something added earlier was never exercised, propose retiring it (`kind: "retire"`).

## 3. Order by capability, then friction

1. **Repeated manual work that a script or skill should own.** Repeated shell commands, areas re-explored from scratch, manual checks. These come first: a new capability moves the baseline; removing friction only gets back to it.
2. **Missing measurement.** Something the human cares about that nothing counts yet.
3. **Friction.** Repeated tool failures, environment errors, or permission blocks.

When the friction traces to a shipped plugin, set `kind: "upstream"` and point the body at the `report` skill.

## 4. Draft at most three

Create each with the Quartermaster MCP `proposal` tool (`operation: "create"`):

- `kind`: `skill`, `skill-improvement`, `rule`, `permission`, `setting`, `plugin`, `routing`, `script`, `retire`, `upstream`, or `docs`
- `target`: the one file, setting, plugin, or command it changes, on one line
- `evidence`: candidate fingerprints behind it
- `expect`: a countable check on one line (e.g., `"npm run build failures per 5 sessions"`)
- `baseline`: that count today (number)
- `body`: what, why, the exact diff or command, and the one-step rollback

Any permission proposal must obey the safety veto list in the `outfit` skill. Never propose a broad rule.

The tool refuses a proposal the human already rejected. Take that as final.

This skill never edits project files or user setup — drafting is all it does.

## 5. Say what happened

A few lines: what you looked at, each proposal by id and title with its evidence, and tell the human to run the `inbox` skill to approve, reject, mark already handled, or defer them.

Proposing nothing is a valid outcome. When nothing is worth the human's time, say so plainly and stop. Never pad a resupply round to look useful.
