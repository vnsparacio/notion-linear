# Checks: move every Linear ticket to Notion

> Owner's test: would each check fail on a plausible wrong implementation? What still needs judgment?

Ids are permanent. Never renumber or reuse one. Mark a dropped requirement `withdrawn` and keep its row. Requirements and negative cases share one sequence.

A row that follows from one of the [Decisions](spec.md#decisions) names its question. F3 (P3) and F9 (P4) also wait on what is [still open](spec.md#still-open).

Fixture: the approved dry-run record, and a fresh read of Linear. "Every row" means every row with a `Linear ID`. Counts come from the approved record, not from [spec.md](spec.md).

## Requirements

| Id | Input | Expected output | Wrong version it catches | Evidence type | Owner |
| --- | --- | --- | --- | --- | --- |
| F1 | The finished run (Q1, Q6) | One row for each ticket in Linear, no more and no fewer, each with the status the record gives it: Done for completed, Canceled for canceled, Duplicate for duplicate | Closed tickets skipped; canceled work shown as Done | command output: counts per team and status, and the set of `Linear ID` values compared with Linear | worker |
| F2 | Every row | `Authorized` unticked; `Runner`, `Route` and `Assignee` empty; none in Ready for Agent. The owner has the re-authorization list | Labels copied into the gate, so old tickets become dispatchable | command output: a query that returns no row | worker |
| F3 | Every row (Q5, Q6, P2; waits on P3) | Exactly one project: the one the owner paired with the ticket's Linear team | One Notion project made for each Linear project, or tickets with no Linear project left without one | command output: counts per Linear team and Notion project | worker |
| F4 | Every ticket with comments (Q2) | Each comment and reply is in the Linear history section with its date and author, oldest first, under the "Copied from Linear" line. The Workpad below it is empty | Replies lost; an old workpad placed where a worker reads the current one | command output: comment counts from the record against the fetched rows | worker |
| F5 | Every row (Q3) | `Linear created` is set; `Linear closed` is set on closed rows only; the status changes are in Linear history | The day of the run shown as the date of the work | command output | worker |
| F6 | Every relation in the record (Q4) | `Blocked by` and `Parent` read back equal to the record, closed tickets included; "Related" and "Duplicate of" lines are in the bodies | The old filter for open tickets still in place | command output: totals by kind, and the differences | worker |
| F7 | Every label in the record (Q8) | In its property, or in the "Linear labels" line. New `Workstream` options are only those the owner added | A label dropped in silence | command output | worker |
| F8 | Every ticket with a pull request (Q9) | `PR` holds the newest; Linear history lists all | Only the first kept where there are several | command output | worker |
| F9 | The documentation pull request (Q1 to Q12, P1; waits on P4) | Each file in the table in [design.md](design.md#what-the-documents-change-to) says what its row says. No document still says that closed tickets stay in Linear, or that only open ones move | The plan is revised but `docs/architecture.md` or `AGENTS.md` still contradicts it | command output: a search for the old statements | worker, reviewer |
| F10 | The trial (Q11): throwaway rows made the way the run will make them, with the longest ticket, a table, images, a quote of several lines, a numbered list inside a bullet, double-backtick code before a checkbox, and `PR` set | Each is created whole and compared by the script. What Notion returns for each case is recorded in the plan. The rows were never authorized and are in the trash | A method that works at 3,000 characters and cuts text at 40,000 | command output | worker |
| F11 | A row that differs from the record in formatting only (Q7) | The run lists the ticket and the place, and goes on. The owner gets the list | Harmless differences stop the run, or pass without being listed | automated test on saved texts | worker |
| F12 | `AGENTS.md` and `docs/playbooks/tracker.md` after the documentation change | The migration run may create a row with the status its ticket has in Linear, except Ready for Agent, and may do nothing else that agents are barred from | The run breaks the rule that agents never set Done; or the exception is so wide that any agent may | reviewer's reading of the text | reviewer |
| F21 | The Notion token, before the first write of the trial and again before the first write of the run (Q11) | It reaches the Tickets and Projects databases and what lies inside them, nothing else. The owner reads this on the token's access settings in Notion. The script lists what the token can reach, without showing the token, and refuses to write if anything else is there | A token for the whole workspace, with which every other check still passes | command output; automated test with a saved list that holds one page too many; the owner's reading, on record | worker, owner |
| F23 | The Notion token after the last write, or when the work is given up (Q11) | The owner revokes it in Notion and says so. The script then makes one read with it, Notion refuses it as unauthorized, and only that result is printed. The owner then deletes the file. Step 4 is not finished before this | A token left working, or a file deleted while the token still works | command output, and the owner's action on record | worker, owner |
| F25 | The dry-run record, after the worktree that made it is removed | A run started from another worktree finds the record, and its checksum is the one noted when it was made. For the real run, that is the one the owner approved | A record kept in the worktree's own `.scratch/`, lost with it | command output, in the trial and before the run | worker |
| F26 | Every ticket that has a Linear project (P1) | Its body has one "Linear project" line with the name in the record. A ticket without one has no such line | The grouping lost with the move to one project for each team | command output: counts per Linear project from the record against the fetched rows | worker |

## Negative cases

| Id | Input | Expected output | Wrong version it catches | Evidence type | Owner |
| --- | --- | --- | --- | --- | --- |
| F13 | Copies of a returned body with a word, a line of code, a link target or a checkbox state changed, text cut at the end, or the Workpad text moved into its title (Q7) | The comparison fails on each and the run stops, naming the ticket | "Formatting may change" read as "anything may change" | automated test on saved texts | worker |
| F14 | A run stopped after some rows and started again | No `Linear ID` appears twice, and no project is created twice | A restart that begins again from the first ticket | command output, in the trial | worker |
| F15 | A field, label or file with no rule; or no approval of the dry run | The dry run stops and lists it. Nothing is created in either case | Unknown fields skipped in silence | automated test, and the owner's approval on record | worker, owner |
| F16 | Linear before and after the run | The same tickets, each with the same last-updated time | A run that comments on or closes the source | command output | worker |
| F17 | A ticket that points to a file stored in Linear (Q10) | The link is in the body, and the ticket is on the owner's list | A broken link nobody was told about | command output | worker |
| F18 | Every commit and pull request of this work | No project, team or person's name, ticket title or Notion id from either tracker | A record or a name legend committed to a public repository | the ID search, and the reviewer's reading | CI, reviewer |
| F19 | Undo, on the trial rows | Every row with a `Linear ID` is in the trash. Rows without one are untouched | A filter that also matches native tickets | command output | worker |
| F20 | NL-5 and NL-45 (Q12) | The plan says that this spec replaces them and where each part of NL-45 went. No agent has changed either one | Two tickets that both claim the migration | command output, and the owner's action in Linear | worker, owner |
| F22 | The script run with an invented token, through a success, a refusal and a crash (Q11) | The token appears in no output, error, record or log. The real token's file is ignored by git, checked by its path alone | An error message that prints the request with its token | automated test; `git check-ignore` on the path | worker |
| F24 | A run of several tickets against a stand-in for Notion that damages the second row | The calls are create, read back, compare, for one ticket at a time. The third ticket is never created | All rows created first and compared at the end | automated test on the order of the calls | worker |

## Needs judgment

- Whether the formatting differences on the list are still "a little": the owner, from the list, after the trial and after the run.
- Whether a migrated project reads as usable history: the owner, on a few rows of one project.
