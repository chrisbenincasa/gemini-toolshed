---
name: review
description: Judge applied Quartermaster changes from subsequent evidence and decide to keep, improve, or roll back. Use when SessionStart reports a change ready for review or when asked whether a change helped.
---

# Review

For each applied change, check whether anything used it since it landed, then put a verdict to the human only where the evidence says something. A change nobody used is a failed trial; rolling it back is a normal outcome.

Quartermaster notifies at session start once 3 sessions have passed since an applied change landed.

## 1. Gather

Call the Quartermaster MCP `proposal` tool with `operation: "list"` and select proposals in status `applied`, `loaded`, or `exercised`.

For each one:
- Read it in full (`operation: "list", id: "<id>"`) for `expect` and `baseline`.
- Read `.agents/quartermaster/changes/C-<n>/change.json` to get its `created` timestamp.
- Call the Quartermaster MCP `evidence` tool with `since` set to that `created` timestamp to read counts after the change landed (skills exercised, shell commands, failures, denials).

If the MCP tools are unavailable, inspect `.agents/quartermaster/` directly and run `node "<plugin-root>/scripts/mine.mjs" "<project-root>"` (noting that hindsight covers the full window rather than strictly post-change).

## 2. Place each change on the ladder

`applied -> loaded -> exercised -> useful`

- **applied:** the recorded files still hold the change. If someone edited or reverted them manually since, say so and stop there for that change.
- **loaded:** the skill, rule, plugin, or setting is visible in this session.
- **exercised:** used after the change landed (skill read, rule area worked in, script run).
- **useful:** the `expect` metric moved the right way from its `baseline`.

Advance each proposal up the rungs it has reached with `operation: "update"` one rung at a time.

Fewer than 3 sessions since the change is too early — list it as waiting and ask nothing.

## 3. Ask only where there is evidence

- **Exercised, metric moved the right way:** recommend **Keep**.
- **Exercised, metric flat or worse:** recommend **Improve** (with a one-line suggestion) or **Roll back**.
- **Never exercised after enough sessions:** report a failed trial and recommend **Roll back**.

Use `ask_question` with the recommended option first for closed verdicts.

## 4. Record and act

Append the verdict and supporting counts to the proposal body via `operation: "update"`. Silence is recorded as silence, never as keep.

- **Keep:** move status to `useful` if not already there.
- **Improve:** draft one new proposal (usually `skill-improvement`) targeting the same item; it waits in `inbox`.
- **Roll back:** call `operation: "rollback", id: "<id>"`. Delete any newly created files named in the rollback response. If any file was modified since apply and left alone, show the diff and ask how to handle it.

End with one short line per change: `id`, rung, verdict (or `waiting`).
