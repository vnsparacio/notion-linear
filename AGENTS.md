# notion-linear

Shared instructions for every coding agent on this repo. Claude Code reads this file through `CLAUDE.md`; Codex reads it directly. Claude-only notes go in `CLAUDE.md`.

## What this is

Notion as the ticket tracker and control plane for agent-built software, replacing Linear. This repo holds the design, the playbooks agents follow, and the Claude Code skills that wrap them. It is also the reference copy: other repositories take their playbooks and skills from here.

Done means a ticket can go from authorized to a merged pull request with Notion as the only tracker, without adding clutter to the owner's Notion sidebar.

## Where things live

| System | Role |
| --- | --- |
| **Notion**, the Engineering page | The Projects and Tickets databases. Tickets are `ENG-n`. Source of truth for what is current. |
| **GitHub** `vnsparacio/notion-linear` | Versioned docs, playbooks, skills, and PRs. Public. |
| **Linear**, team `notion-linear` (`NL-n`) | The tracker before Notion. Every ticket in it, the `NL-n` ones included, has moved to Notion. No new tickets. See Transition. |

```
docs/architecture.md   layout in Notion, lifecycle, the dispatch gate
docs/schema.md         every property, formula and view
docs/workflow.md       statuses, gates, handoff, parallel work
docs/playbooks/        step-by-step procedures; tracker.md holds the Notion operations
docs/decisions.md      decision log
docs/migration-plan.md the move of every Linear ticket to Notion: its plan and its result
docs/symphony-notion-adapter.md   the Symphony adapter profile
specs/                 spec templates (specs/_template/) and a worked example (specs/_example/)
scripts/pr-status.mjs  one status line per open pull request: checks, risk, review policy, next step
config/                notion.example.json; notion.local.json is git-ignored
control-room/          the owner's Control room, a Notion custom block (spike); see its README
.claude/               skills, the ticket-worker subagent, shared permissions
```

## Rules

- **Notion pages have a parent, always.** A page created without one lands at the top level of the owner's private section. Tickets go in the Tickets data source; project docs go under the project's row; nothing else is created. Two exceptions: the Control room page under the Engineering page ([D22](docs/decisions.md#d22-the-control-room-page-is-the-one-page-created-without-a-parent)), and the project rows that the migration run may create in the Projects data source (Workflow rules).
- **The Workpad is the only scratch space in Notion.** Plans, progress, evidence and handoff notes go in the ticket's Workpad section. Never create a page per plan, diff or run.
- **This repository is public.** No Notion page, data source or view IDs, no personal page names, no email addresses, no tokens in any committed file. IDs live in `config/notion.local.json`. The one exception is the comment that Notion's own GitHub connection posts by itself on a linked pull request, with a link that holds the ticket's page ID and title ([D25](docs/decisions.md#d25-the-link-that-notion-comments-on-a-pull-request-is-accepted)); what a person or an agent writes still holds no Notion ID.
- **The gate belongs to the owner.** Never tick `Authorized`, never set `Runner` or `Route`, never assign a ticket to a person.
- **Verify, do not assume.** After writing to Notion, fetch it back. The connector does not return formula values, so never report a formula result you did not see.
- **Secrets** only in git-ignored files or the agent environment. Prefer the Notion connector over a raw API token.

## Definition of done

There is no app here. A change is done when:

1. Every acceptance check on the ticket has been run or observed, and the result is in the Workpad.
2. A playbook or skill change has been exercised against real Notion rows, with the calls that were made listed in the PR.
3. `git grep -niP -e '\b[0-9a-f]{32}\b' -e '\b[0-9a-f]{32}[^0-9a-f]' -e '[^0-9a-f][0-9a-f]{32}\b' -e '[^0-9a-f][0-9a-f]{32}[^0-9a-f]' -e '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}' -- . ':!config/notion.example.json'` finds no Notion ID.

## Workflow rules

- One ticket, one branch, one PR. The branch contains the lowercase ticket id (`eng-12-short-title`), the PR title starts with it (`ENG-12: ...`), and the body ends `Closes ENG-12`.
- Never push to `main`, never move a ticket to Done or Ready for Agent. The owner authorizes.
- Never merge, with one exception: the session the owner is talking to may merge a pull request that the owner names there, under the conditions in `docs/workflow.md`, Merging for the owner. Workers, the dispatcher, reviewers, CI jobs and scheduled runs never merge.
- On Done, one exception: the dispatcher (`/dispatch`) sets Done on a ticket whose `Writer` is empty, once GitHub shows its pull request as merged. No other agent sets Done, apart from the migration run, as follows.
- On the status of a new row, one exception: the migration run in `docs/migration-plan.md` may create a row in Tickets with the status that its dry-run record gives it, Done, Canceled and Duplicate included. That is the status which the plan's [status table](docs/migration-plan.md#statuses) maps the ticket's Linear status to, and it is never Ready for Agent. This exception and the next one cover nothing else that agents are barred from, and no other agent or run.
- On project rows, one exception: the migration run in `docs/migration-plan.md` may create the rows in Projects that its dry-run record marks as new, once the owner has approved that record, with the `Name` and `Repo` that the record gives and no other value. In the body of those rows and of the existing project row, it may write the one "From Linear" section that the record holds for the row. It changes no other property and no other text of a project row, adds no property or option, and creates no page outside Tickets and Projects.
- On In Progress: the dispatcher also sets it, once, on a ticket whose pull request was opened outside the queue, while `Writer` is empty. Which tickets: `docs/playbooks/tracker.md`, A pull request opened outside the queue.
- In Review means finished, not approved. The dispatcher also sets it when all that is left is paths for the owner to inspect, including code with no risk class (`risk-unclassified:`). For any other open reason it does not. The same rule applies to a ticket that is not authorized, if its `Runner` is empty or Claude.
- Stay inside the ticket's scope. Discovered work becomes a follow-up ticket in Backlog.
- Conventional commits (`feat(skills): ...`, `docs(playbooks): ...`).
- Start and end every session with the handoff ritual in `docs/playbooks/handoff.md`.

## Commands

In Claude Code these are slash commands; in Codex, say them in plain words and follow the playbook.

| Say | Playbook |
| --- | --- |
| `resume`, at the start of any session | `docs/playbooks/handoff.md`, Start of session |
| `work ticket ENG-12` | `docs/playbooks/work-ticket.md` |
| `decompose <notes>` | `docs/playbooks/decompose.md` |
| `spec ENG-12` | `docs/playbooks/spec.md` |
| `review ticket ENG-12`, from a session that did not build it | `docs/playbooks/review.md` |
| `address review ENG-12` | `docs/playbooks/address-review.md` |
| `handoff`, before stopping | `docs/playbooks/handoff.md`, End of session |
| `insights` | `docs/playbooks/insights.md` |

## Transition

The pilot passed on 2026-12-29 (D20 in `docs/decisions.md`). This repo's new work is filed as `ENG-n` in Notion and goes through the gate like any other ticket. The playbooks apply to `ENG-n` tickets.

Every Linear ticket, closed ones included, moved to Notion on 2026-12-30 (UTC) ([result](docs/migration-plan.md#result-of-the-run)). This repository's `NL-n` tickets moved with the rest. Do not look for open work in Linear: the move changed nothing there, so a ticket that shows as open there is an old copy.

A moved ticket is a row in Tickets with an `ENG-n` id, and keeps its old id in `Linear ID`. To find `NL-12`, query the Tickets data source in rows mode with a filter on `Linear ID` (`propertyType: "text"`, `string_is`, `NL-12`). It goes through the gate like any other ticket, and the move authorized none.

File no new `NL-n` ticket. Outside that migration, do not copy tickets between the two trackers.

Symphony has not run against Notion ([profile and status](docs/symphony-notion-adapter.md)), so it still reads Linear.
