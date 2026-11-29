---
name: apply
description: Apply one accepted Quartermaster proposal by id, snapshot its prior bytes first, run its verification check, and report the one-step rollback.
---

# Apply

Apply exactly one proposal by its id (e.g. `P-0007`). If no id was given, call `proposal` with `operation: "list", status: "accepted"` to show which proposals are ready, ask which one to apply, and stop.

All calls below go to the Quartermaster MCP `proposal` tool. If that tool is missing, say so and perform each step carefully on `.agents/quartermaster/`.

## 1. Load and check status

Read it with `operation: "list", id: "<id>"`.

Refuse unless its status is `accepted`. State the current status and the next move in one line (e.g., `"P-0007 is draft. Run the inbox skill to approve it first."`). Never apply any other status, and never treat the user asking to apply as bypassing approval.

## 2. Record before writing

Call `operation: "record-change"` with `id` and `files` listing EVERY file the change will create or edit (relative to project root). This snapshots each existing file's prior bytes into `.agents/quartermaster/changes/C-<n>/prior/` and records which files are newly created.

Do this BEFORE any write. If `record-change` fails, stop and report: an unrecorded change cannot be safely rolled back.

## 3. Make exactly the change

Apply the exact diff or command from the proposal body, nothing more. If it no longer applies cleanly (target file moved or changed), stop, call `operation: "update", id: "<id>", status: "expired"`, and report why it went stale.

Once the edit is complete, call `operation: "update", id: "<id>", status: "applied"`. This also saves the post-edit bytes into `changes/C-<n>/after/` so a future rollback never overwrites later human edits. Do not edit recorded files after marking `applied`.

## 4. Run its check

Run the proposal's `expect` check now if it can be verified immediately (e.g., command exits 0, JSON parses, `inspect-facts.mjs` reports valid rule/skill frontmatter and budget).

If the immediate check fails, roll back (step 6) and report. Checks that require future sessions (skill invocation, drop in failure count) belong to the `review` skill.

## 5. Report

A few concise lines:
- What changed, by file
- The check result (or `"pending — run the review skill after 3+ sessions"`)
- The one-step rollback: run `review` or call `proposal(operation: "rollback", id: "<id>")`

## 6. Rolling back on failure

Call `operation: "rollback", id: "<id>"`. It restores every pre-existing file that still matches what the change wrote and lists any newly created files to delete (`toDelete`) — delete those listed files yourself. Any file edited by a human after `applied` is left untouched and reported with a diff; never overwrite it blindly.
