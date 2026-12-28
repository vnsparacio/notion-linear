# Migration plan: Linear to Notion

What a migration of open work would move, how each value maps, and what has no home. Nothing has been created or changed in either tracker.

- **Queried:** 2026-12-28, from Linear, read-only. The Notion side is [schema](schema.md) and the mapping in [architecture](architecture.md#mapping-from-linear); the live Notion databases were not queried.
- **Open** means status type triage, backlog, unstarted or started. Archived, completed, canceled and duplicate issues are not moved.
- **Teams** are Team A, B and C. The legend is a comment on the ticket for this plan, not in this repository. The tracker of this project is not part of the migration.
- **Schema additions:** the `Linear ID` text property on Tickets, the `Local` runner and the `pi` and `swift` routes are live in Notion and pending in [schema](schema.md) (pull request #10). No open issue maps to `Local`, `pi` or `swift`.
- **Gate properties:** the run never sets `Route`, `Runner` or `Authorized`, and never moves a ticket to Ready for Agent. They belong to the owner; the dry run prints the values the labels suggest, and the run lists the tickets [for the owner to re-authorize](#re-authorization-list).

## Summary

| | Team A | Team B | Team C | Total |
|---|---|---|---|---|
| Open issues | 59 | 3 | 0 | 62 |
| Projects with open issues | 6 | 1 | 0 | 7 |
| Blocked-by relations, both ends open | 16 | 0 | 0 | 16 |
| Parent and sub-issue relations, both ends open | 8 (under 3 parents) | 0 | 0 | 8 |
| Of those relations, crossing a team boundary | 0 | 0 | 0 | 0 |

Team C has no open issues, so nothing of it moves.

## Open issues by status

Every workflow status the source teams define, not only those in use. A dash means the team does not have that status.

| Linear status | Team A | Team B | Team C | Notion `Status` |
|---|---|---|---|---|
| Triage | 0 | - | - | Triage |
| Watch | 4 | - | - | Watch |
| Backlog | 42 | 2 | 0 | Backlog |
| Todo | 0 | 0 | 0 | Backlog (no equivalent) |
| Ready for Agent | 1 | 0 | 0 | Backlog; on the [re-authorization list](#re-authorization-list) |
| In Progress | 2 | 0 | 0 | In Progress |
| Rework | 0 | 0 | 0 | Rework |
| In Review | - | 1 | 0 | In Review |
| Human Review | 10 | - | - | In Review |
| Merging | 0 | - | - | Merging |
| Done | not moved | not moved | not moved | Done |
| Canceled | not moved | not moved | not moved | Canceled |
| Duplicate | not moved | not moved | not moved | Duplicate |

## Projects

One row in Projects per Linear project with open issues. Project names are omitted; the numbers only separate the rows.

| Team | Project | Open issues | Open issues by status |
|---|---|---|---|
| A | 1 | 34 | Backlog 17, Human Review 10, Watch 4, In Progress 2, Ready for Agent 1 |
| A | 2 | 7 | Backlog 7 |
| A | 3 | 6 | Backlog 6 |
| A | 4 | 5 | Backlog 5 |
| A | 5 | 5 | Backlog 5 |
| A | 6 | 2 | Backlog 2 |
| B | 1 | 3 | Backlog 2, In Review 1 |

Every open issue belongs to a project. Team A has one more project with no open issues; it is not moved.

| Linear project field | In use (A / B) | Projects property |
|---|---|---|
| Name | 6 / 1 | `Name` |
| Status Backlog | 6 / 0 | `Status` Backlog |
| Status In Progress | 0 / 1 | `Status` In Progress |
| Priority Urgent, High, Medium | 5 / 1 (A: 1 Urgent, 2 High, 2 Medium; B: 1 Urgent) | `Priority`, same value |
| Priority none | 1 / 0 | left empty |
| Short description | 6 / 1 | `Summary` |
| Long description | 6 / 1 | Row page body, Vision section |
| Lead | 5 / 1 | `Lead` |
| Target date | 0 / 1 | `Target date` |
| Team | 6 / 1 | `Repo`: the GitHub `owner/name` of the project's repository, supplied by the owner at run time |
| Links | 1 / 1 | No property: list in the page body |
| Milestones | 1 / 0 | No property: list in the page body |
| Project updates | 0 / 1 | No home (6 updates): proposed dropped, stays in Linear |

## Labels

Every label on an open issue. Lane and execution-system label names are generalized.

| Label | Team A | Team B | Notion property and value |
|---|---|---|---|
| Improvement | 4 | 2 | `Type` Improvement |
| Feature | 0 | 1 | `Type` Feature |
| source: human | 28 | 0 | `Source` Human |
| source: Product Scout | 4 | 0 | `Source` Product Scout |
| source: Repo Steward | 1 | 0 | `Source` Repo Steward |
| agent-standard | 10 | 0 | Suggests `Route` standard and `Runner` Codex. Owner applies |
| route:standard | 0 | 1 | Suggests `Route` standard. Owner applies |
| Claude agent label | 0 | 1 | Suggests `Runner` Claude. Owner applies |
| Owner-only execution label | 10 | 0 | `Authorized`, left unticked by the run (open decision 2). Also suggests `Runner` Codex. Owner applies |
| Workstream labels, one per lane (2 labels) | 0 | 3 | `Workstream`, one option per lane, added before the run |
| reliability | 27 | 0 | No property: keep as text in the body (open decision 3) |
| security | 20 | 0 | same |
| tech-debt | 16 | 0 | same |
| architecture | 14 | 0 | same |
| documentation | 10 | 0 | same |
| agent-quality | 10 | 0 | same |
| research | 4 | 0 | same |
| product-discovery | 4 | 0 | same |

- 10 Team A issues have no label.
- The 10 issues with `agent-standard` are the same 10 that carry the owner-only execution label.
- No open issue has a Bug label, a deep route label or an Observability Steward source label.
- Where no label gives `Type`, `Workstream` or `Source`, the property is left empty.
- The run leaves `Route` and `Runner` empty on every ticket, so no migrated ticket is dispatchable until the owner sets them.

## Other issue fields

| Linear field | Team A | Team B | Notion |
|---|---|---|---|
| Title | 59 | 3 | `Title` |
| Identifier | 59 | 3 | `Linear ID`. `Ticket ID` is assigned by Notion |
| Description | - | - | Ticket body. No open issue's description links a file uploaded to Linear |
| Priority High | 22 | 0 | `Priority` High |
| Priority Medium | 18 | 0 | `Priority` Medium |
| Priority Low | 4 | 0 | `Priority` Low |
| Priority Urgent | 0 | 1 | `Priority` Urgent |
| No priority | 15 | 2 | left empty |
| Assignee | 10 | 1 | Dropped: agents never assign tickets to a person (see [architecture](architecture.md#why-this-does-not-clutter)) |
| Estimate, due date, cycle, milestone | 0 | 0 | Nothing to move |

`Risk` has no Linear source and stays empty.

## Comments, attachments and relations with no home

| Item | Team A | Team B | Proposal |
|---|---|---|---|
| Workpad threads | 10 | 0 | Ticket body, Workpad section |
| Plan and handoff comments | 0 | 2 | Ticket body, Workpad section |
| Other comment threads | 6 (on 2 issues) | 0 | Ticket body, under a "Linear history" heading in the Workpad |
| Replies inside the threads above | 2 | 0 | Keep with their thread |
| Documents (issue, project or other) | 0 | 0 | Nothing to move |
| Issue attachments | 0 | 1 (a repository link) | Link in the body. Use `PR` only for a pull request |
| Related relations, both ends open | 30 | 0 | No relation property: keep as a "Related" line in both bodies |
| Related relations to a closed issue | 22 | 5 | Dropped |
| Blocked-by relations on a closed issue | 10 | 0 | Dropped: already satisfied |
| Duplicate relations from closed issues | 2 | 0 | Dropped |
| Creator, created and updated dates, status history | all | all | Dropped: Notion sets its own times. Linear stays as the archive |

Reactions and subscribers were not checked and are proposed dropped.

## Relation rules

The set is the open issues of the source teams. These rules decide every relation of an issue in it.

| Other end | Relation | Rule | Count today (A / B) |
|---|---|---|---|
| In the set | Blocked-by | Set `Blocked by` | 16 / 0 |
| In the set | Parent and sub-issue | Set `Parent` | 8 / 0 |
| In the set | Related | "Related" line in both bodies | 30 / 0 |
| Closed issue | Blocked-by | Dropped: the blocker is resolved | 10 / 0 |
| Closed issue | Related | Dropped and counted | 22 / 5 |
| Closed issue | Duplicate | Dropped and counted | 2 / 0 |
| Closed issue | Parent, or an open issue blocking it | Dropped and counted | 0 / 0 |
| Open issue outside the set | Any | The run stops | 0 / 0 |

Closed means completed, canceled or duplicate.

## Re-authorization list

A ticket that was authorized or queued in Linear (it carries the owner-only execution label, or its status is Ready for Agent) is not authorized or queued by the run. The one in Ready for Agent lands in Backlog; the others take the status in the table above. All are left with `Authorized`, `Runner` and `Route` unset.

The run writes a list of these tickets to `.scratch/`, by `Linear ID`, with the Linear status and the suggested `Route` and `Runner`, and gives it to the owner to re-authorize in Notion. Today it has 10 tickets, all in Team A: the 10 with the owner-only execution label, which include the 1 in Ready for Agent.

## Order of operations for the real run

1. **Prepare.** Confirm `Linear ID` is on Tickets. The owner adds the `Repo` and `Workstream` options and gives the run each project's `owner/name`, kept in `.scratch/`. Dispatchers for both trackers are stopped and nobody edits the source issues until step 6 is done.
2. **Dry run** (below). The owner approves its output.
3. **Projects.** Before each create, look up the Linear project id in the run record (`.scratch/`) and skip it if present. If it is not recorded but a rows-mode query of Projects filtered on `Name` finds a row, stop and ask the owner: a stopped run may have created it. Otherwise create the row, with `Repo`, and record its page against the id at once. 7 rows in all.
4. **Tickets.** Create the 62 rows with properties and body, `Route` and `Runner` empty, `Authorized` unticked, related to their project. So that a stopped run can be restarted, before each create query the Tickets data source in rows mode, filtered on the `Linear ID` property equal to that issue's identifier (as [the tracker reference](playbooks/tracker.md#find-a-ticket) looks rows up, not with Notion search):
   - **No match:** create the row.
   - **One match:** fetch it and compare its properties, body and project with the dry-run record. If they agree, skip it. If anything is missing or differs, stop and report it to the owner.
   - **More than one match:** stop and report it to the owner. The run does not pick one or delete any.
5. **Relations.** Only now that every row exists: set `Parent` (8) and `Blocked by` (16). Setting them again after a restart changes nothing.
6. **Verify.** Compare counts per project, status and label with the dry run. Fetch a sample of rows and compare them with their source. Give the owner the [re-authorization list](#re-authorization-list).

## Dry run

The dry run makes no write call to either tracker.

1. Query Linear again for open issues and their projects, with the same filters as this plan.
2. Apply the mappings and [relation rules](#relation-rules) above and build one record per row that would be created, plus the lists of kept and dropped relations.
3. Print the records, one line each. A project line has the Linear project id, `Status`, `Priority` and `Repo`. A ticket line has `Linear ID`, the Linear project id, `Status`, `Priority`, `Type`, `Workstream`, `Source`, and the suggested `Route` and `Runner`, marked as for the owner to set and not written by the run. Then print the re-authorization list, and the totals, including kept and dropped relations by rule, next to the counts in this plan.
4. Stop and report, without creating anything, if any status or label has no rule, any project has no `owner/name`, any relation points at an open issue outside the set, or a total differs from the plan. A relation to a closed issue never stops the run.

The output and the run record hold issue identifiers, project ids and repository names, so they stay in a git-ignored path (`.scratch/`), never in a commit or pull request. Keep them until the run is verified: the owner uses the suggested values, and undo uses the record.

## Undo

- **Tickets:** every migrated ticket carries `Linear ID`. Filter Tickets to rows where `Linear ID` is not empty and move them to the trash. Their relations go with them.
- **Projects:** `Linear ID` is on Tickets only, so it does not find project rows. Trash the rows recorded in step 3, after checking that no other ticket is related to them (open decision 4).
- **Options** added to `Repo` and `Workstream` can stay, or be removed by hand.
- **Linear** needs no undo: the run does not write to it.

## Open decisions for the owner

1. **Re-authorization.** Which of the 10 tickets on the [re-authorization list](#re-authorization-list) to authorize and queue again. Recommended: decide after the run is verified.
2. **Gate properties.** The run writes none of `Route`, `Runner` or `Authorized`. 11 tickets have labels that suggest `Route` and `Runner`, and 10 of them carry the owner-only execution label. Recommended: set the properties and tick `Authorized` yourself from the dry-run output.
3. **Category labels** (8 labels in the table above). Recommended: keep them as a "Linear labels" line in the body. The alternative is a new multi-select property.
4. **Project rows.** Keep a local record of created rows (recommended), or add `Linear ID` to Projects too.
5. **Work in flight.** 13 issues are In Progress, In Review or Human Review. Finish them in Linear before the run (recommended), or move them and set `PR` and `Branch` by hand.
6. **Old backlog.** Move all 62, or close stale issues in Linear first.
