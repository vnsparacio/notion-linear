# ENG-66: insights on the agent pipeline

> Owner's test: could two reasonable engineers read this and build different things? Decide the disputed case now, under Decisions.

All six [decisions](#decisions) are recorded. The text below, and the other three files, follow them.

## User

The owner, deciding whether the routes and the fix-round cap are right.

## Problem

Nothing shows how the pipeline does over many tickets. Each ticket shows its own `Attempts` and pull request, one at a time.

## Current behavior

Checked on 2026-12-29 about 20:30 UTC, on `main` at `d2a65c7`, in the live Tickets database, its synced pull request rows and `gh pr list`. Nothing was written.

- No script, database view or control room tab reports throughput, duration or fix rounds.
- `Attempts` is filled in on the authorized tickets that have run. `Checks` and `PR status` exist only from about ENG-35 on, and hold the latest value only.
- No property holds when a ticket was authorized or merged. `Updated` is the last edit, not the merge: ENG-37 merged at 17:01 and shows 17:20.
- GitHub has the open and merge time of every pull request. The synced pull request rows in Notion have the same dates, but only from pull request #34 on.
- `Activity` exists and is empty on every row. The work that fills it (ENG-59's spec) is not built.

What the data already says, over two days. It was counted by hand from the queries above, over the 37 tickets that are authorized and Done:

| Route | Tickets | No fix round | One | Two |
| --- | --- | --- | --- | --- |
| standard | 32 | 23 | 6 | 3 |
| deep | 5 | 2 | 1 | 2 |

From pull request opened to merged: median 0.3 hours, longest 7.8 hours.

### Which numbers the stored data supports

| Number | Computed from | Can it be computed today? |
| --- | --- | --- |
| Tickets merged in each week | `Status`, `PR`, GitHub's merge time | Yes |
| Where authorized tickets ended up: merged, canceled, still open | `Authorized`, `Status`, `PR` | Yes. A ticket that was unticked afterwards drops out |
| Pull request opened to merged | `PR`, GitHub's open and merge times | Yes |
| Filed to merged (not what the ticket asks for) | `Created`, GitHub's merge time | Yes, except for migrated tickets, whose `Created` is the day of the migration |
| Fix rounds per ticket | `Attempts` minus 1 | Yes. It counts what agents recorded |
| Split by route, runner, type, workstream, project | `Route`, `Runner`, `Type`, `Workstream`, `Project` | Yes. Only the latest value of each |
| **Authorized to merged** | the `gate` line in `Activity`, GitHub's merge time | **No. Needs `Activity`**, from the day it is written (ENG-60, ENG-62). Earlier tickets never get it |
| Time waiting for the owner (In Review to merged) | `status` lines in `Activity` | No. Needs `Activity` |
| How often a ticket was blocked | `run` lines in `Activity` | No. Needs `Activity`. Today only `Agent blocked` now |
| Cost in money or tokens | nothing | No. Needs a new source, which this spec does not have. Left out |

## Desired outcome

The owner says `insights` in a session and gets a short report: how many tickets got through, how long they took and how many fix rounds they needed, by route and type. Every figure says how many tickets it rests on.

## Non-goals

- Building it here.
- Cost in money or tokens.
- A new view, page, property or database. Nothing is added to Notion.
- A stored history of reports. A report is printed, not saved.
- Changing the fix-round cap or any route. The report informs; the owner decides.
- Filling in authorization times for past tickets.

## Examples

A report. The numbers are invented.

```
Pipeline, all authorized tickets, read 2026-12-30 09:00 UTC
Tickets: 41. Merged 37, canceled 1, open 3.
Merged by week (from Monday): 12-28: 37

                     merged   PR open to merged     authorized to merged    fix rounds 0 / 1 / 2 / 3+
                              median, longest       median, longest
all                      37   0.3h, 7.8h (37)       1.2h, 6.0h (9 of 37)    25 / 7 / 5 / 0
route standard           32   0.3h, 7.8h (32)       1.0h, 6.0h (7 of 32)    23 / 6 / 3 / 0
route deep                5   0.4h, 2.1h (5)        2.5h, 3.0h (2 of 5)     2 / 1 / 2 / 0
type Feature             20   ...

Not recorded: authorized time on 28 merged tickets.
```

- **A ticket merged before `Activity` was written.** It counts everywhere except "authorized to merged", where the report says "9 of 37".
- **A closed ticket brought over from Linear.** It is not authorized, so it is not in the report.
- **A Linear ticket that was open, then authorized and worked in Notion.** It counts like any other.
- **A ticket the owner had a session do directly, never authorized.** It is not in the report.

## Failure states

- **The ticket query was cut short.** "The ticket list is incomplete. No report." Nothing else is printed.
- **GitHub cannot be read.** "GitHub could not be read. No report."
- **A group with no tickets**, or none with a time: "none", never 0 hours.
- **A ticket with a value that cannot be read** (no `Attempts` or an `Attempts` of 0, a line in `Activity` that does not fit the form, a `PR` that is not a pull request of this repository): it is left out of that one figure and counted under "Not recorded".
- **A ticket that is Done with no merged pull request.** Counted as "done without a merge", and in no time.

## Decisions

The options, the reasons beside them and the recommendation are the planner's. The answers are the owner's, who took each recommendation.

| Disputed case | Options | Decision | Decided by |
| --- | --- | --- | --- |
| **D1.** Which numbers. Affects F1 to F4 | (a) Tickets merged by week, where authorized tickets ended up, authorized to merged, pull request open to merged, fix rounds. The middle two together show how much of the time is review and the owner's merge. (b) Only the ticket's three: throughput, authorized to merged, fix rounds. Shortest, but shows no duration at all until `Activity` has lines. (c) (a) plus time waiting for the owner and times blocked. Says more, and both stay empty until `Activity` is built. Recommended: (a) | (a) | the owner, in the session, 2026-12-29 |
| **D2.** Split by what. Affects F5 | (a) Route and type. Runner and project only once there is more than one value, which there is not today. (b) Route, runner, type, project and workstream, always. A long report with columns that say the same thing. (c) Route only. Enough to tune routes, silent on bugs against features. Recommended: (a) | (a) | the owner, in the session, 2026-12-29 |
| **D3.** Where it is shown. Affects F1, F7, F11 and the plan | (a) A script prints it when the owner asks in a session. Nothing new in Notion, no deploy, reads GitHub. Costs asking an agent, and it is not there at a glance. (b) A tab in the control room. At a glance. Costs a new column or two in **Data access**, a deploy, and it cannot read GitHub with its present access, so every time needs a property or `Activity`. (c) Chart views on the Tickets database. Native and live. Adds views; they can average `Attempts` by route, but a duration needs new date properties and a formula. (d) A report saved as a page. Kept over time, and it clutters Notion. Recommended: (a) | (a) | the owner, in the session, 2026-12-29 |
| **D4.** Where "authorized" gets its time. Affects F3 | (a) The first `gate` line in `Activity` that says yes. No new property. Nothing before `Activity` is written. (b) A new date property, `Authorized at`, that the dispatcher fills from page history. Easy to sort and chart. One more property, more playbook steps, and history reaches about 90 days. (c) The report reads page history itself. Covers some past tickets. Several large calls per ticket, every run. (d) Do not measure it; report filed to merged. Works today and counts time in Backlog too. Recommended: (a) | (a) | the owner, in the session, 2026-12-29 |
| **D5.** Which tickets count, and so how migrated ones are kept out. Affects F6 | (a) Only tickets with `Authorized` ticked: what went through the gate. Closed tickets from Linear are not ticked, so they need no rule of their own. Leaves out work the owner had a session do directly. (b) Every Done ticket with a merged pull request, leaving out any with a `Linear ID`. Includes direct work, and drops Linear tickets that were later worked here. (c) Every ticket. Linear's closed work swamps the figures. Recommended: (a) | (a) | the owner, in the session, 2026-12-29 |
| **D6.** Build now, or wait for `Activity`. Affects the plan's order | (a) Build once the form of a line is defined (ENG-60). Authorized to merged fills up as tickets are worked, and says how many it has. (b) Wait until `Activity` has been written for a week or so. No half-empty column, and no numbers meanwhile. Recommended: (a) | (a) | the owner, in the session, 2026-12-29 |
