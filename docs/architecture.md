# Architecture

## Goal and constraint

Notion replaces Linear as the tracker for agent-built software. The hard constraint is that Notion must not get cluttered: adding projects and tickets must never add pages to the sidebar or bury unrelated work.

The design assumes many projects with many tickets each.

## Layout

One hub page and two databases. Nothing else is created at the top level.

```
Engineering                      the only top-level page
├─ Control room (page)           the owner's queue, a custom block; the one page outside the databases
├─ Projects   (database)         one row per project
│    └─ row page                 vision, docs as sub-pages, a board of its own tickets
└─ Tickets    (database)         one row per ticket, related to one project
     └─ row page                 goal, acceptance checks, workpad
```

The hub is linked from the owner's existing workspace index page, the same way every other area is.

The Control room page is an exception for that page only: it is created at the top level and moved under Engineering straight away ([D22](decisions.md#d22-the-control-room-page-is-the-one-page-created-without-a-parent)).

## Why this does not clutter

- **Rows are not sidebar pages.** A database shows as one entry however many rows it holds.
- **One Tickets database for every project.** A new project is one new row in Projects, created from a template. The template embeds a Tickets board filtered to the project it is used on, so each project gets its own board without a new database.
- **The sidebar shows capped views, not the page tree.** A dedicated sidebar tab holds three database-view sections (Needs me, Running, Active projects), each limited to eight rows.
- **Default views hide finished work.** Done, Canceled and Duplicate tickets stay in the database but drop out of every working view.
- **Assignee is for humans only.** Agents never assign tickets to the owner, so agent work does not flood the owner's personal task list.

Known gap: ticket pages still appear in Notion search and Recents.

## Rules for agents

1. Write only to rows in Tickets, the body of your own ticket, or pages under your project's row. The migration run has an exception in `AGENTS.md`, Workflow rules, for the project rows and the "From Linear" sections in its approved record.
2. Never create a page without a parent. A parentless page lands at the top level of the owner's private section.
3. Plans, progress and evidence go in the ticket's Workpad section, never in a new page.
4. Never set `Authorized`. Never move a ticket to Done, apart from the dispatcher's one exception in `AGENTS.md`, Workflow rules. The migration run has an exception there too, for the status that it creates a row with. Never merge, apart from the one exception in [workflow.md](workflow.md#merging-for-the-owner).
5. Out-of-scope work becomes a new Backlog ticket in the same project, unauthorized.

## Mapping from Linear

| Linear | Notion |
|---|---|
| Team (one per repo) | Row in Projects ([D23](decisions.md#d23-every-linear-ticket-moves-to-notion-closed-ones-included)). Its `Repo` is rolled up to its tickets |
| Project | A "Linear project" line in the body of each of its tickets, and a heading in the "From Linear" section on its team's project page |
| Issue | Row in Tickets |
| Workflow statuses | One `Status` property shared by all projects |
| Owner-only execution label | `Authorized` checkbox |
| Agent system (label per system) | `Runner` select: Claude, Codex or Local |
| Route label group | `Route` select: standard, deep, pi or swift. It must [pair with `Runner`](schema.md#dispatch-gate) |
| Workstream label group | `Workstream` select |
| Type labels | `Type` select |
| Source labels | `Source` select |
| Blocked by relation | `Blocked by` / `Blocking` self-relation |
| Parent and sub-issues | `Parent` / `Sub-tickets` self-relation |
| Issue identifier (`ABC-12`) | `Ticket ID`, one prefix for the whole database |
| Workpad and plan comments | Workpad section in the ticket body. On a migrated ticket the old ones are comments like any other |
| Comments of a migrated ticket | Collapsed "Linear history" section in the ticket body, above the Workpad |
| Created and closed dates, status history | `Linear created` and `Linear closed`; the status changes are lines in the Linear history section |
| Linked pull requests | `PR` holds the newest. The Linear history section lists all of them |
| Issue templates | Database templates |
| GitHub integration | `GitHub Pull Requests` property on Tickets ([D20](decisions.md#d20-the-notion-pilot-passed)) |
| Cycles, estimates | Dropped: unused |

Single-select properties enforce "exactly one route" and "exactly one workstream" by type, which Linear needed label groups for.

## Ticket lifecycle

```
Triage / Watch ─► Backlog ─► Ready for Agent ─► In Progress ─► In Review ─► Done
                               (owner)            (worker)      (finished)     (merge)
                                                      ▲              │
                                                      └── Rework ◄───┘  (owner asks for changes)
```

| Status | Group | Set by | Meaning |
|---|---|---|---|
| Triage | To-do | Filing agent | Filed by an agent, not yet looked at |
| Watch | To-do | Owner | Worth tracking, no action planned |
| Backlog | To-do | Planner, workers | Proposed, not authorized |
| Ready for Agent | To-do | Owner | Queued for dispatch |
| In Progress | In progress | Worker, or the dispatcher for a PR opened outside the queue | Claimed, or its PR is waiting on CI or review |
| Rework | In progress | Owner | Changes wanted; next dispatch picks it up |
| In Review | In progress | Dispatcher, or the worker where the repo has no CI | Finished: checks green, review passed, and no open thread except those that wait for an owner decision. The owner may still have paths to inspect |
| Merging | In progress | Owner | Merge under way. An agent that merges for the owner does not set it |
| Done | Complete | Dispatcher, or the merge itself through Notion's GitHub property | Merged |
| Canceled, Duplicate | Complete | Owner | Dropped |

## The dispatch gate

A ticket may be started, or worked on further, when all of these hold:

- `Authorized` is ticked
- `Runner` and `Route` are an [allowed pair](schema.md#dispatch-gate), not merely both set
- its status is Ready for Agent, In Progress or Rework
- every `Blocked by` ticket is Done, Canceled or Duplicate, while the ticket is waiting in Ready for Agent

The `Dispatchable` formula computes this in the database, and the Symphony adapter is specified to read it there. Agents on the Notion connector, `/dispatch` included, cannot read formula values. They use the [queue query](playbooks/tracker.md#queue), which repeats the rule, so a change to the formula needs the same change in the query.

## How the commands map

| Command | In Linear, before the move | Notion |
|---|---|---|
| `/decompose` | Create issues in Backlog with blockers and a suggested route | Create rows in Tickets from the Ticket template: Status Backlog, `Authorized`, `Runner` and `Route` unset, `Project`, `Type`, `Workstream`, `Blocked by`, and a recommended route in the body |
| `/dispatch` | Query Ready for Agent and Rework with one route label and no open blockers | Run the [queue query](playbooks/tracker.md#queue) with `Runner` = Claude, leave rows with a `Writer` alone, launch workers up to the cap |
| `/dispatch` shepherding | Move a finished ticket to In Review | Set `Status` to In Review; `scripts/pr-status.mjs` is unchanged because it reads GitHub |
| `/work-ticket` | Move to In Progress, comment the plan, branch with the ticket id | [Claim](playbooks/tracker.md#claim) the ticket (`Writer`, `Claim generation`), set `Status` to In Progress, write the plan in the Workpad, set `Branch`, `PR`, `Agent status`, increment `Attempts`, release the claim at hand-off |
| `/address-review` | One fix round from PR threads | Unchanged except status and Workpad updates go to Notion |
| Blocked worker | Comment and stop | Tick `Agent blocked`, write the reason in `Agent status` and the Workpad, stop. The owner replies in [`Owner note`](playbooks/tracker.md#owner-note) or a comment and unticks it |
| Codex via Symphony | Symphony polls Linear | Symphony polls the Tickets data source through a Notion tracker adapter ([profile and status](symphony-notion-adapter.md)). Not yet run against a live Notion, so Symphony still reads Linear |

Branch and PR naming keep the ticket id (`eng-12-short-title`, `ENG-12: ...`), which is also what Notion's GitHub linking keys on.

## Not possible through the Notion connector

These were found while building and need a manual step or a different path:

- **Formula values are not readable.** Row queries return a reference for formula and rollup properties, not the value. The Notion REST API is expected to return the value; the connector does not.
- **Formula filters cannot be set on a view.** The Dispatch queue view filters on `Authorized`, `Runner`, `Route` and `Status`, but the "no open blockers" condition has to be added in the Notion app (filter: `Dispatchable` is checked).
- **The GitHub pull requests property cannot be created.** It needs the Notion GitHub connection, set up in the app. This is done for Tickets.

## Rollout

1. Skeleton in Notion. Done.
2. Manual steps in the Notion app: connect GitHub and add the pull requests property (done), and add the `Dispatchable` filter to the Dispatch queue view (not done).
3. Port the Claude Code skills and run one small project end to end.
4. Symphony adapter: built on the owner's fork, tested against stubs only. Still to do: a run against a live Notion and the smoke test.
5. Move every ticket from Linear, closed ones included, following the [migration plan](migration-plan.md). Done on 2026-12-30 (UTC): see the [result](migration-plan.md#result-of-the-run).
