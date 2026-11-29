---
name: inbox
description: Review waiting Quartermaster proposals and decide Approve, Reject, Already handled, or Later using interactive prompts. Use when the session notice says proposals are waiting or when asked to open the Quartermaster inbox.
---

# Inbox

Review Quartermaster proposals waiting for a decision (`draft` or `offered`) and record the human's answer through the `proposal` MCP tool (`quartermaster` server). Never decide on the human's behalf.

## 1. List waiting proposals

Call the Quartermaster MCP `proposal` tool twice:
- `operation: "list", status: "draft"`
- `operation: "list", status: "offered"`

If none are waiting, also run `operation: "list"` (no status filter) to summarize any `accepted` (ready to apply) or in-trial (`applied`/`loaded`/`exercised`) proposals in one line, and stop.

## 2. Present and decide each proposal

For each waiting proposal:

1. Call `proposal` with `operation: "list", id: "<P-XXXX>"` to read its full body, evidence, expect, baseline, and rollback.
2. Show a concise markdown summary of the proposal:
   - **ID & kind:** `<id>` (`<kind>`) -> `<target>`
   - **Evidence:** fingerprints and what triggered it
   - **Expect / Baseline:** `<expect>` (baseline: `<baseline>`)
   - **Proposed change & rollback:** brief summary of the exact diff/command and how to undo it
3. Ask the human for their decision using the `ask_question` tool with these four options:
   - `(Recommended) Approve` (or put whichever option fits best first, never pressuring)
   - `Reject (never propose again)`
   - `Already handled`
   - `Later`
4. Act on the chosen answer:
   - **Approve:** call `proposal` with `operation: "decide", id: "<id>", decision: "approve"`.
   - **Reject (never propose again):** if the human didn't supply a reason yet, ask briefly in plain text for their one-line reason (required for `rejected.md`), then call `proposal` with `operation: "decide", id: "<id>", decision: "reject", reason: "<their words>"`.
   - **Already handled:** call `proposal` with `operation: "decide", id: "<id>", decision: "handled"` (and `reason` if they gave one).
   - **Later:** call `proposal` with `operation: "decide", id: "<id>", decision: "later"`.

## 3. Offer to apply approved proposals

After processing the inbox, summarize the recorded decisions in one short list. If any proposals are now `accepted`, offer to run the `apply` skill on each approved id (one at a time, only if the human says yes).
