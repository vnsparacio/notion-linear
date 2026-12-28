@AGENTS.md

# Claude Code specifics

- Everything shared lives in `AGENTS.md` and `docs/`. Codex works from the same files, so put a new rule there, not here, unless it is about a Claude-only mechanism.
- Slash commands in `.claude/skills/` are thin wrappers over `docs/playbooks/*.md`. Edit the playbook, not the wrapper.
- `/dispatch` and the `ticket-worker` subagent are Claude-only: parallel background workers, one git worktree each. They take tickets whose `Runner` is Claude.
- `Route` selects the model: `standard` runs on Sonnet, `deep` on Opus.
- Start each `Agent status` line with `claude:`.
- Connectors: Notion and GitHub. A worker in a worktree reads `config/notion.local.json` from the main checkout; the command is in `docs/playbooks/tracker.md`.
