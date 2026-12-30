# notion-linear

Recreating my Linear workflow in Notion, so Notion becomes the ticket tracker and control plane for my coding-agent workflows (Claude Code and Codex via Symphony).

## Status

| Piece | State |
|---|---|
| Notion skeleton: hub page, Projects and Tickets databases, templates, views, sidebar tab | Built 2026-12-28 |
| Symphony tracker adapter for Notion | Built and merged on the owner's fork of Symphony. Tested against stubs only: no live call to Notion, smoke test not run |
| Claude Code skills and playbooks, pointed at Notion | On `main`. The pilot passed on 2026-12-29: two tickets, ENG-4 (pull request 34) and ENG-6 (pull request 39), ran end to end from Notion, each authorized, worked by one dispatched worker, reviewed, merged and Done |
| CI: tests, JSON validity, Notion ID check, relative links | On `main` |
| Claude review GitHub Action | On `main`. The review job has run on pull requests; the `@claude` mention job has not been exercised |
| PR status script | On `main`: `scripts/pr-status.mjs` joins the decision table, evidence collector and risk classifier, and `/dispatch` uses it |
| GitHub pull request linking in Notion and merge-to-Done | The GitHub pull requests property is connected on the Tickets database and links a pull request to its ticket. Merge-to-Done is confirmed: the property set ENG-4 to Done two seconds after its pull request was merged. What it does when a pull request is closed without a merge has not been seen |
| Migration of every Linear ticket, closed ones included | Decided ([D23](docs/decisions.md#d23-every-linear-ticket-moves-to-notion-closed-ones-included)) and run on 2026-12-30: all 459 tickets are in Notion. The script's closing check failed on a fault of its own, and the owner accepted the move on separate checks ([result](docs/migration-plan.md#result-of-the-run)). The owner then revoked the token, and the script confirmed that Notion refuses it |

The pilot passed on 2026-12-29 ([D20](docs/decisions.md#d20-the-notion-pilot-passed)), so Notion is the tracker for this project's new work. Every Linear ticket, open or closed, moved to Notion on 2026-12-30 (UTC) and keeps its old id in `Linear ID`. Linear stays as a read-only archive for now, and no agent writes to it ([D27](docs/decisions.md#d27-linear-stays-as-a-read-only-archive-and-the-migration-runs-exceptions-end)). Symphony has not run against Notion yet, so it still reads Linear.

## Docs

- [Architecture](docs/architecture.md): the layout in Notion, the rules that keep the sidebar quiet, and how each command maps onto it.
- [Schema](docs/schema.md): every property, status and view in the two databases.
- [Workflow](docs/workflow.md) and [playbooks](docs/playbooks/): how agents work a ticket, with the exact Notion operations in [tracker.md](docs/playbooks/tracker.md). Agent rules are in [AGENTS.md](AGENTS.md).
- [Symphony Notion adapter](docs/symphony-notion-adapter.md): the adapter profile for Symphony's tracker contract.
- [Decisions](docs/decisions.md): the decision log, with what is still open.
- [Move your Linear workspace to Notion](docs/migrating-from-linear.md): a step-by-step guide to `scripts/migrate-linear.mjs`, for your own tickets.
- [Prior art](docs/prior-art.md): existing projects reviewed and what was borrowed from each.

## Local configuration

Notion page and data source IDs are not committed. Copy `config/notion.example.json` to `config/notion.local.json` and fill it in; the local file is git-ignored.
