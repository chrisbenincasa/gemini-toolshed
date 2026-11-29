---
name: map
description: Create the codebase map as an AGENTS.md index plus one card per area in .agents/map/. Use to map, onboard or document a repo, or to start a map for a new project.
---

# Map the codebase

The map is plain Markdown files in your project, so Antigravity loads the index automatically via `AGENTS.md` and reads area cards on demand. Nothing is injected per turn.

```text
AGENTS.md                   includes @[Codebase Map](.agents/codebase-map.md)
.agents/codebase-map.md     the index, always loaded via AGENTS.md, 40 lines at most
.agents/map/<area>.md       one card per area, read before modifying files in that area
```

Never erase existing instructions in `AGENTS.md` — only append `@[Codebase Map](.agents/codebase-map.md)` if not already present (or create `AGENTS.md` containing that line).

## The files

**Index** (`.agents/codebase-map.md`), no frontmatter:

- Start with: `Before modifying files in an area, read its map card in .agents/map/<area>.md.`
- What the system is, in two or three lines.
- The areas, one line each: name, what it owns, its card path (`.agents/map/<area>.md`).
- The three to five key flows, each as a chain of areas or files ("request -> router -> billing -> ledger").
- Where the commands live (build, test, run), if the repo does not say so already.

**Card** (`.agents/map/<area>.md`), about 2 KB at most:

```markdown
---
paths:
  - "src/billing/**"
verified-at: <output of git rev-parse HEAD>
---
# Billing
What it owns, in a sentence.
- Entry points: files an agent starts reading from.
- How it works: the few facts you cannot see from a file name.
- Touches: other areas it calls or is called by.
- Watch out: traps that cost someone time.
```

Rules for a card: write facts you checked in the code, with file paths. No incident history, no lessons, no hand-written guidance, no copied code. `refresh` rewrites a card from the code, so anything else on it is erased the next time. Globs use `**` and must match real files. No braces or negation in `paths`: list each pattern on its own line. A name with no slash (`README.md`) matches at any depth. Write `/README.md` for the top folder only. Never start a pattern with `./`. Keep them to the area.

## Steps

1. **Check what exists.** If `.agents/codebase-map.md` exists, stop and offer the `refresh` skill instead.
2. **Greenfield (empty repo, scaffold or only a spec).** Ask two or three questions: what the system is for, the stack, the areas the person expects. Write the index (and include it in `AGENTS.md`) with the intended areas marked "planned". Add cards when code exists. Skip the investigation.
3. **Investigate.**
   - Small repo: read it yourself. Entry points, top-level folders, manifests, test layout, how the pieces call each other.
   - Large repo (hundreds of source files): launch read-only `research` subagents in parallel (`invoke_subagent` with `TypeName: "research"`), one per top-level area or package (or use `run_workflow` for very large repos). Each scout returns its area's purpose, entry points, key files, neighbours and traps. Scouts never write.
4. **Propose, then ask.** Put the proposal in one message: the areas with their globs, the key flows, anything you could not tell. Ask the person to confirm or correct, with your recommended answer first so "yes" accepts it. One round. If they hand it over ("you decide"), take your recommendation and say so.
5. **Write.** You, the main session, write `.agents/codebase-map.md`, ensure `AGENTS.md` includes `@[Codebase Map](.agents/codebase-map.md)`, and write each `.agents/map/<area>.md` card. Fill `verified-at` with the current `git rev-parse HEAD`. Run the status script located two directories up from this `SKILL.md` file:
   ```bash
   node "<plugin-root>/scripts/map-status.mjs"
   ```
   Fix any card whose globs match no file, use `./`, or are over size.
6. **Show the diff** (`git status` and `git diff`, or the new files). Do not commit. Explain that `AGENTS.md` loads the index at session start, cards are read before touching an area, and `refresh` re-derives cards that go stale.

## Sizing

A repo with a handful of areas needs a handful of cards. If you are past ten, merge areas. If a card cannot fit in 2 KB, the area is too big: split it by what an agent would want to read next.

## Done

The index is under 40 lines and included from `AGENTS.md`, every card has `paths` and `verified-at`, the status script shows no empty globs or oversize cards, and the person has seen the files.
