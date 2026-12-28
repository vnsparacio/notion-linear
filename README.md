# notion-linear

Recreating my Linear workflow in Notion, so Notion becomes the ticket tracker and control plane for my coding-agent workflows (Claude Code and Codex via Symphony).

## Status

| Piece | State |
|---|---|
| Notion skeleton: hub page, Projects and Tickets databases, templates, views, sidebar tab | Built 2026-12-28 |
| Symphony tracker adapter for Notion | Built and merged on the owner's fork of Symphony. Tested against stubs only: no live call to Notion, smoke test not run |
| Claude Code skills and playbooks, pointed at Notion | On `main`. No skill has been run end to end as a slash command against Notion; the pilot has not run |
| CI: tests, JSON validity, Notion ID check, relative links | On `main` |
| Claude review GitHub Action | On `main`. The review job has run on one pull request; the `@claude` mention job has not been exercised |
| PR status script | Decision table, evidence collector and risk classifier are on `main` as library modules. The command that joins them is in progress |
| GitHub pull request linking in Notion and merge-to-Done | Not started |
| Migration of open Linear tickets | Not started |

Until the pilot passes, Linear remains the tracker for this project.

## Docs

- [Architecture](docs/architecture.md): the layout in Notion, the rules that keep the sidebar quiet, and how each command maps onto it.
- [Schema](docs/schema.md): every property, status and view in the two databases.
- [Workflow](docs/workflow.md) and [playbooks](docs/playbooks/): how agents work a ticket, with the exact Notion operations in [tracker.md](docs/playbooks/tracker.md). Agent rules are in [AGENTS.md](AGENTS.md).
- [Symphony Notion adapter](docs/symphony-notion-adapter.md): the adapter profile for Symphony's tracker contract.
- [Decisions](docs/decisions.md): the decision log, with what is still open.
- [Prior art](docs/prior-art.md): existing projects reviewed and what was borrowed from each.

## Local configuration

Notion page and data source IDs are not committed. Copy `config/notion.example.json` to `config/notion.local.json` and fill it in; the local file is git-ignored.
