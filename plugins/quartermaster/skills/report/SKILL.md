---
name: report
description: Draft a sanitized upstream issue when friction traces to a shipped plugin. Always shows the draft for human review; never posts automatically.
---

# Report

Draft one upstream issue for friction caused by a shipped plugin, show it to the human, and let them review and send it. Never post on your own.

## 1. Pin down the plugin and version

From the request (a plugin name or an `upstream` proposal id read via `proposal(operation: "list", id: "<id>")`), identify the plugin. Inspect its `plugin.json` (`name`, `repository`, `homepage`) and check environment versions (`node -v`, OS). If no upstream repository is known, ask the human or stop.

## 2. Make sure it is upstream

Verify from evidence or reproduction (error text, failing hook, unexpected tool behavior) that the issue is not caused by local workspace rules, local settings, or another plugin. If it is local, treat it as a normal workspace proposal instead of an upstream issue.

## 3. Search existing issues first (if `gh` is available)

```bash
gh issue list --repo <owner/repo> --state all --search "<two or three generic words from the error>" --limit 20
```

Search using generic words from the error text only. If an existing issue matches, show it and offer a comment instead of opening a duplicate.

## 4. Draft

```markdown
**Plugin:** <plugin> (Antigravity, Node <version>, <OS>)

**What happened**
<one or two lines>

**Repro**
1. ...
2. ...

**Error text**
<exact text, sanitized>

**Expected**
<one line>

**Workaround**
<what works today, or "none found">
```

Sanitize everything before showing it: replace usernames, home directories, project/company names, repo names, emails, hostnames, tokens, and keys with placeholders like `<home>`, `<project>`, `<token>`. Keep the generic error wording. Never include user prompts, transcripts, or unrelated code.

## 5. Hand it over

Show the title and body and ask the human to check it for anything private. Only if they explicitly ask you to file it, run `gh issue create --repo <owner/repo> --title "<title>" --body-file <file>` with the exact text they approved, share the link, and update the `upstream` proposal body if applicable.
