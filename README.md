# notion-linear

Recreating my Linear workflow in Notion, so Notion becomes the ticket tracker and control plane for my coding-agent workflows (Claude Code and Codex via Symphony).

## Status

| Piece | State |
|---|---|
| Notion skeleton: hub page, Projects and Tickets databases, templates, views, sidebar tab | Built 2026-12-28 |
| Symphony tracker adapter for Notion | Built and merged on the owner's fork of Symphony. Tested against stubs only: no live call to Notion, smoke test not run |
| Claude Code skills and playbooks, pointed at Notion | On `main`. One ticket, ENG-4 (pull request 34), has run end to end from Notion: authorized, worked by one dispatched worker, reviewed, merged and Done |
| CI: tests, JSON validity, Notion ID check, relative links | On `main` |
| Claude review GitHub Action | On `main`. The review job has run on pull requests; the `@claude` mention job has not been exercised |
| PR status script | On `main`: `scripts/pr-status.mjs` joins the decision table, evidence collector and risk classifier, and `/dispatch` uses it |
| GitHub pull request linking in Notion and merge-to-Done | The GitHub pull requests property is connected on the Tickets database and linked pull request 34 to ENG-4. Merge-to-Done was seen once and is not confirmed: ENG-4 read Done within a minute of the merge with no agent write, but whether the property's auto-update set it is not known |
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
