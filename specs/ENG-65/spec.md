# ENG-65: a ticket's status follows its pull request, whoever opened it

> Owner's test: could two reasonable engineers read this and build different things? Decide the disputed case now, under Decisions.

The owner has answered all seven [decisions](#decisions). The text below follows the answers.

## User

The owner, looking at the board or the Needs me view while pull requests are open. Some of those were opened by `/dispatch` workers, others by hand or by a session the owner was talking to.

## Problem

A pull request that no dispatched worker opened does not move its ticket until it is merged. The board shows work that is finished as if it were still being built, or not started.

## Current behavior

Checked on 2026-12-29, on `main` at `d2a65c7`: the rules, the dispatch skill, `scripts/`, the live Tickets database, all 85 pull requests, and Notion's help pages.

| Step | Who sets the status today |
| --- | --- |
| Work starts | The worker, when it claims: In Progress |
| Pull request opened | Nobody. Notion links it to the ticket |
| CI and review finished | The dispatcher: In Review, but only on an authorized ticket with `Runner` Claude |
| New push after In Review | The dispatcher: back to In Progress |
| Merged | Notion's GitHub connection: Done. The dispatcher is the fallback |
| Closed without a merge | Nobody. The dispatcher lists it for the owner |

**It happens in practice.** ENG-26 and ENG-31 were started in a session on the owner's instruction, with `Authorized` not ticked. Both were In Progress with their pull request open, and Done after the merge. By its Workpad, ENG-31 had passed CI, and its review had found nothing wrong and left two risks for the owner, which is the dispatcher's rule for In Review. Neither has the mark that the dispatcher leaves when it sets In Review. Its queries return only authorized tickets, so it could not see them.

**A second worker can start on the same ticket.** If somebody opens a pull request by hand for an authorized ticket in Ready for Agent, the ticket's `PR` property stays empty. The dispatcher sends such a ticket to the owner only when `PR` is filled, so by its rules it would launch a worker. This was read in the skill, not seen happening.

### What Notion's GitHub connection can do

| Tried or read on 2026-12-29 | What came back |
| --- | --- |
| Page history of ENG-31, from just before pull request 64 was opened until after | The connection filled `GitHub Pull Requests`, two seconds after the opening. `Status` did not change |
| The same for ENG-57 and pull request 84 | The same, three seconds after |
| The same for ENG-31 until after the merge | `Status` from In Progress to Done by the merge, at 16:00:51, two seconds after it |
| Page history of ENG-15, which was Done, while pull request 61 was opened and merged. That pull request closes ENG-24 and has "(amends ENG-15)" in its title | **The connection linked it to ENG-15 too.** `Status` did not change, but the ticket was Done already, so this does not show what would happen to an open one |
| The links of ENG-17 | Pull request 75, "(amends ENG-17)", is linked in the same way. Pull request 85 names `specs/ENG-15` in its body only, and is not linked to ENG-15 |
| Notion's help page, [as archived a year ago](https://web.archive.org/web/20251231133200/https://www.notion.com/help/github) | The property has an Auto-update section, where a status is chosen for each of four events: Opened, Review Requested, Approved and Merged. Closing words in the description lead to Done on a merge; referring words link only. Draft and closed are not mentioned |
| [The same page today](https://www.notion.com/help/github) | It describes a different feature, a database sync, and no longer mentions the property or its settings. Whether the four choices are still offered is not known |
| Connector, `notion-get-data-source-property` on `GitHub Pull Requests` | A plain relation. The auto-update settings are not in the answer, so an agent can neither read nor change them |
| Connector, fetching the data source of linked pull requests | Not found. One linked pull request can be fetched as a page, with its number, title, dates and a link to its state |
| GitHub, all 85 pull requests | No review was ever requested, and all 462 reviews are comments. One account opens every pull request, and GitHub does not let an author approve their own. **So of the four events, only Opened and Merged can occur here** |
| The same | 48 changes to draft and 49 back to ready. `/dispatch` toggles draft to ask for a new review, so draft says little about progress |

Not tried: what the Opened setting does when it is on, because that changes the live database. Nothing found says what it does to a ticket that is already further along, to one named only in a title, or for a pull request from a stranger's fork.

## Desired outcome

On each dispatcher run, a ticket's status catches up with its pull request, whether or not a worker opened it.

| Pull request | Ticket's status before | Move |
| --- | --- | --- |
| Open, draft or not, seen for the first time | Triage, Watch, Backlog or Ready for Agent | In Progress |
| Open, seen for the first time | In Progress, not authorized, with `PR` empty | None. `PR` is filled, so that the next rows apply |
| Finished: exactly today's rule for In Review | In Progress | In Review |
| New push after the dispatcher set In Review | In Review | In Progress, as today |
| Merged | Any that is not complete | Done, as today |
| Closed without a merge | Any | None. Listed for the owner |
| Turned to draft, back to ready, or reopened | Any | None by itself |

Every other combination moves nothing.

**Already In Progress, authorized, with `PR` empty** is handled as today, as an interrupted run, also when somebody opened the pull request by hand. A worker that stopped before it recorded its pull request leaves the same row, so the dispatcher cannot tell the two apart. It may launch a worker to continue. By `docs/playbooks/handoff.md` that worker first compares the pull request with the Workpad, and stops if they disagree. The remaining risk is in the [plan](plan.md#risk).

**The opening move happens once.** In the same call the dispatcher fills the empty `PR` property. With `PR` filled, there is no opening move again. So if the owner puts the ticket back in Backlog while the pull request is open, it stays there.

**In Review keeps its meaning**: finished, not approved.

### Which pull request counts

- Its branch is in this repository, not in a fork. The repository is public, so anybody can open a pull request with a ticket id in its title.
- Its branch contains the ticket id, or its title starts with it, as in `ENG-31: ...`. An id elsewhere in the title does not count, and if branch and title name different tickets, neither moves.
- It is the only open one for the ticket, or the one in `PR`.

### What a move never does

- Set Ready for Agent, Rework, Merging, Canceled or Duplicate, or set Done for anything but a merge.
- Tick `Authorized`, set `Runner` or `Route`, or make an unauthorized ticket dispatchable.
- Launch a worker, now or on a later run, only because the ticket is now In Progress.
- Touch a ticket whose `Writer` is filled. It catches up on the first run after the claim is released.
- Touch a ticket with `Agent blocked` ticked, except as the skill does today.
- Repeat the opening move after the owner has set another status.

### Tickets that are not authorized

Only those whose `Runner` is empty or Claude are in scope (D3b). They get the moves above and nothing else: no worker, no fix round, no `Agent blocked`, no `PR status`, and no request for a new review. Whatever else the pull request needs is listed for the owner, with the words "not authorized".

One whose `Runner` is Codex or Local is not moved, and nothing is written to it, not even `PR`. Its pull request is listed for the owner. This is looked at on every run, so a change of `Runner` counts from the next one.

## The rules this changes and keeps

| File | Changed | Kept |
| --- | --- | --- |
| `AGENTS.md` | Workflow rules: one sentence added, that the dispatcher sets In Progress on a ticket whose pull request was opened outside the queue. On In Review: it also applies to a ticket that is not authorized (D4) | Agents never set Ready for Agent. Done only by the dispatcher, for a merged pull request with `Writer` empty. In Review means finished, not approved. The gate is the owner's. Who may merge |
| `docs/workflow.md` | Ticket lifecycle: a new line into In Progress, and that In Review covers these tickets | Owner gates, Merging for the owner, the gate as agents see it, one writer |
| `docs/playbooks/tracker.md` | Claim: the list of what the dispatcher may write gets `PR`, only when empty (D6). Queue: a query for unauthorized tickets with a pull request. Hand off for review: the new moves, and which tickets they reach | The claim, and that the dispatcher needs an empty `Writer`. A worker never sets In Review here. The owner moves tickets of another runner, authorized or not (D3b). The Never list |

`docs/schema.md`, `docs/architecture.md` and the dispatch skill follow; see [design.md](design.md#interfaces).

## How it fits with what is there

- **Notion's Done on a merge** stays, and stays first. No other setting of the connection is turned on.
- **The dispatcher's rules** for In Review, a new push and Done are reused as they are, for more tickets.
- **The activity timeline** (`specs/ENG-59`): a move by the dispatcher is a `status` line with actor `dispatcher`, written in the same call. That is its form and its rule, so nothing in it changes. An unauthorized ticket gets no `pr` lines, because those are compared with `PR status`, which it does not have.
- **Where it would conflict:** if Notion moved tickets on Opened (D1 b), it would not check `Writer`. The dispatcher would also take an authorized ticket that is In Progress without `PR ready` for an interrupted run, and launch a worker on somebody else's pull request.

## Non-goals

- Changing who may merge, authorize or start work.
- The `PR status` property and building the timeline.
- Tickets without a pull request, and pull requests without a ticket. The second kind is listed for the owner, as today.
- Other repositories, and `NL-n` tickets.
- Moves between dispatcher runs.

## Examples

- **By hand, not authorized.** ENG-70 is in Backlog. The owner opens `ENG-70: Fix the footer`. The next run sets In Progress, fills `PR`, and reports `ENG-70: In Progress, PR #90 opened outside the queue, not authorized`. A later run finds CI and the review passed, sets In Review and marks the commit. The merge sets Done.
- **By hand, authorized and waiting.** ENG-71 is in Ready for Agent. The run moves it to In Progress in the same way and launches no worker.
- **Another runner's, not authorized.** ENG-75 is in Backlog with `Runner` Codex, and somebody opens a pull request for it. Nothing is written. The run lists it for the owner.
- **A worker holds it.** ENG-72 has a `Writer`. Nothing changes, whatever its pull request says.
- **Named in passing.** A pull request on branch `eng-74-amend`, titled "ENG-74: Amend the header (amends ENG-73)", moves ENG-74 only.
- **Closed.** The pull request of ENG-70 is closed without a merge. The ticket keeps its status, and the run lists `ENG-70: PR #90 closed without a merge`.

## Failure states

- **From a fork.** Nothing moves. It is listed as a pull request with no ticket.
- **Two open pull requests for one ticket, and `PR` is empty.** Nothing moves; both numbers are listed.
- **The id has no ticket.** Nothing moves; it is listed.
- **GitHub cannot be read.** No status changes. The report says so.
- **`Writer` fills just before the write.** The write is skipped, and the next run looks again.
- **No dispatcher runs.** Nothing moves except Done.

## Decisions

All answered by the owner on 2026-12-29. The owner gave no reasons; those in the table are the planner's.

| Disputed case | Options | Decision | Decided by |
| --- | --- | --- | --- |
| **D1.** Who makes the moves before the merge | (a) The dispatcher, on its next run. It checks the claim and knows what finished means. Costs: a move waits until somebody runs `/dispatch`. (b) Notion's Opened setting, turned on by the owner. Moves within seconds, but only this one step; it ignores the claim, and what it does to tickets named in passing, already Done, or from a fork is unknown. It needs a trial, and a change to the dispatcher so that no second worker starts. (c) A job in GitHub Actions. Every step within minutes, but it is a new writer to every ticket, with a stored Notion token, where `AGENTS.md` prefers the connector. Recommended: (a) | `(a)` | The owner, in the session, 2026-12-29 |
| **D2.** What opening a pull request does | (a) In Progress, draft or not, from Triage, Watch, Backlog and Ready for Agent. Costs: it takes a ticket out of the Triage view or the queue the owner put it in. (b) The same, but not while it is a draft. A draft then looks like work that has not started, and a waiting ticket can still get a second worker. (c) Nothing until it is finished, then straight to In Review. Fewer moves, but the board shows nothing in between. Recommended: (a) | `(a)` | The owner, in the session, 2026-12-29 |
| **D3.** Which tickets | (a) Those of this repository that are not authorized, and those with `Runner` Claude. (b) Also authorized tickets of Codex and Local. One rule for all, but the Symphony adapter may not write `Writer`, so the dispatcher cannot tell whether a worker is on the ticket. Today the owner moves these. (c) Only authorized tickets with `Runner` Claude. Leaves out ENG-26, ENG-31 and the like. Recommended: (a) | `(a)` | The owner, in the session, 2026-12-29 |
| **D3b.** Which tickets that are not authorized, when `Runner` is filled | (a) Narrow: only those whose `Runner` is empty or Claude. The rule that the owner moves tickets of another runner stays whole. Cost: the owner moves these by hand. (b) Wide: any of them, whatever the `Runner`. More tickets follow their pull request, and that rule is changed. Recommended: (a) | `(a)` | The owner, in the session, 2026-12-29 |
| **D4.** May a ticket that is not authorized reach In Review? | (a) Yes, by the same rule. A ticket with no `Spec` counts as needing none, as for authorized ones, and the report says "no spec, not authorized". Cost: nobody confirmed that it needs no spec. (b) No, it stops at In Progress and is listed. Stricter, but the case that prompted this ticket stays half solved. Recommended: (a) | `(a)` | The owner, in the session, 2026-12-29 |
| **D5.** A pull request closed without a merge | (a) The status stays and the owner is told. Cost: the owner has to move it. (b) Back to Backlog. Tidy, but the pull request may be closed only to be replaced, and `Authorized` may still be ticked on a ticket that looks unplanned. (c) Canceled. Drops the ticket when only the attempt was dropped, and agents may not set it today. Recommended: (a) | `(a)` | The owner, in the session, 2026-12-29 |
| **D6.** May the dispatcher fill an empty `PR` property? | (a) Yes, only when it is empty, in the call that makes the opening move. It is how the move happens only once, and how a later close is noticed. Cost: a fifth property the dispatcher may write. (b) No. The dispatcher would then need another mark for "seen", or would move a ticket again after the owner had moved it back. Recommended: (a) | `(a)` | The owner, in the session, 2026-12-29 |

Decided by the planner, because they do not look different to the owner: which pull request counts, that a ticket with two of them does not move, and the wording of the reports.
