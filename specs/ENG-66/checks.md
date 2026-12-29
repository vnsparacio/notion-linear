# Checks: insights on the agent pipeline

> Owner's test: would each check fail on a plausible wrong implementation? What still needs judgment?

Ids are permanent. Never renumber or reuse one. Mark a dropped requirement `withdrawn` and keep its row. Requirements and negative cases share one sequence.

Evidence type is one of: automated test, command output, screenshot or recording, owner's judgment. Owner is whoever produces or confirms the evidence: worker, CI or owner.

Fixture: a ticket query result and a pull request list, both made up, with tickets on two routes and two types: merged, canceled, open and Done without a merge; one with `Activity` and one without; a closed Linear ticket that is not authorized; and an open Linear ticket that was authorized and merged. Every authorized ticket in it has runner Claude and belongs to project A.

The ids follow the answers to [D1 to D6](spec.md#decisions).

## Requirements

| Id | Input | Expected output | Wrong version it catches | Evidence type | Owner |
| --- | --- | --- | --- | --- | --- |
| F1 | The fixture | The totals of merged, canceled and open tickets, and merged tickets per week from Monday, in UTC, equal the hand counts | Counts pull requests, not tickets; groups by local week or by `Created` | automated test | CI |
| F2 | A ticket whose `Updated` and `Activity` `pr` line are hours after its merge | Both times use GitHub's merge time of the pull request in `PR`. Median and longest, with the count | Takes the merge time from `Updated` or from the dispatcher's reading | automated test | CI |
| F3 | Tickets with: a `gate` yes line; two of them; none; one marked "noticed"; a value whose oldest lines were dropped | The first yes line is used. The last three are "not recorded", and the figure says "n of m" | Falls back to `Created`; uses the latest tick; uses a time that is only when somebody noticed | automated test | CI |
| F4 | `Attempts` of 1, 2, 3, 4, 0 and empty on merged tickets | Fix rounds 0, 1, 2, 3+ and two "not recorded" | Counts `Attempts` as rounds; counts empty as 0; reports minus one round for 0 | automated test | CI |
| F5 | The fixture, then a second run with two of its authorized tickets changed: one to runner Codex, one to project B | Both runs have rows for all, each route and each type. Only the second has runner rows (Claude, Codex) and project rows (A, B) | Always prints every split; splits are not of the same tickets as "all" | automated test | CI |
| F6 | The fixture | The closed Linear ticket and the never-authorized ticket are in no figure. The open Linear ticket that was authorized is in all that apply | Excludes by `Linear ID`; counts every Done row | automated test | CI |
| F7 | The playbook followed on the live database | A report. For one route, its merged count and fix-round counts equal a count by hand of the same query. The calls are listed in the pull request | A script that passes its fixture but not the connector's real output | command output | worker |

## Negative cases

What must not happen, or must fail cleanly. One for each failure state in [spec.md](spec.md).

| Id | Input | Expected output | Wrong version it catches | Evidence type | Owner |
| --- | --- | --- | --- | --- | --- |
| F8 | A query result that says there is more | "The ticket list is incomplete. No report.", a failing exit, and no figure | Reports on the first page only | automated test | CI |
| F9 | `gh` fails, or returns as many pull requests as it was asked for | "GitHub could not be read. No report.", a failing exit, and no figure | Treats tickets with no pull request found as not merged | automated test | CI |
| F10 | A type whose tickets are all open | "none" for its times | Prints 0 hours, `NaN` or crashes | automated test | CI |
| F11 | The live run of F7 | No property of any ticket changed, no page or view was made, and no file in the repository | Saves the report to Notion or commits it | command output, and reading the script and playbook | worker, reviewer |
| F12 | A broken `Activity` line, a `PR` from another repository, a Done ticket with no merge | Each is left out of its one figure and counted under "Not recorded" or "done without a merge"; the rest is unchanged | One bad row stops the report or is silently dropped | automated test | CI |

## Needs judgment

- Whether the report is readable and tells the owner what to tune. The owner, on the first real one.
- Whether the agent copied the output and computed no figure itself. No check row can show this for a later session. The owner, on the first real one: compares the agent's reply with the output of the script run in that session. Every line and figure must match, and the reply must add no figure, such as a sum, average or percentage.
