# A project that already has a team and tools

Most projects are not empty. Outfit changes as little as it can and never decides for teammates.

## Personal or for the team

A team project is one with other git authors or committed `.agents/` / `AGENTS.md` files.

- In a team project, prefer personal config (`~/.gemini/config/`) until the human says the team adopts a plugin or workflow.
- Adding a workspace plugin or editing committed `AGENTS.md` is a team decision: show the diff in the working tree and let the human commit it through the team's normal review process.
- In a solo project, workspace scope (`.agents/`) is fine.

## What the team already has

- **A committed codebase map or rules from another tool**, referenced by `AGENTS.md` or `GEMINI.md`: leave them alone. Offer `codebase-mapper` only as a team decision.
- **Guidelines outfit writes down** in a team repository are the team's: write them in the working tree and show the diff rather than hiding a personal copy.
- **The project's own skills and rules** for starting an issue, naming branches, opening pull requests, or releasing: name them in what you found and preserve their approval steps.

## What stays out of git

Quartermaster's records (`.agents/quartermaster/`) carry their own `.gitignore` (`*`) written automatically on first use, so personal proposals, rejections, and rollback snapshots stay out of git unless a team explicitly deletes that `.gitignore` to share them.
