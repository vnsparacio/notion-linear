# Checks: a ticket's status follows its pull request

> Owner's test: would each check fail on a plausible wrong implementation? What still needs judgment?

Ids are permanent. Never renumber or reuse one. Mark a dropped requirement `withdrawn` and keep its row. Requirements and negative cases share one sequence.

Evidence type is one of: automated test, command output, screenshot or recording, owner's judgment. Owner is whoever produces or confirms the evidence: worker, CI, reviewer or owner.

Fixture: for tests, recorded pull request data. For live checks, throwaway tickets and small pull requests that the owner agrees to, in this repository. No other row is changed for a check. The dispatcher steps of a live check run in a session, one step at a time, with the calls listed.

The rows follow the recommended answers. Another answer changes the rows named under [Dependencies](plan.md#dependencies).

## Requirements

| Id | Input | Expected output | Wrong version it catches | Evidence type | Owner |
| --- | --- | --- | --- | --- | --- |
| F1 | An unauthorized ticket in Backlog and a ready pull request opened by hand. The dispatcher runs | `Status` In Progress and `PR` filled, in one call. The report says it was opened outside the queue and is not authorized | Looks at authorized tickets only; two calls | command output | worker |
| F2 | The same with a draft | The same move | Waits for ready | command output | worker |
| F3 | An authorized Claude ticket in Ready for Agent, `PR` empty, with a pull request opened by hand. The dispatcher runs twice | In Progress, with `PR ready` in `Agent status`. No worker is launched on either run | Launches a second worker at once, or on the next run as an interrupted ticket | command output | worker |
| F4 | The ticket of F1 once its line is merge-ready or owner review | In Review, with the commit mark. The report says "no spec, not authorized" | Holds forever for a missing spec; sets In Review while CI still runs | command output | worker |
| F5 | The ticket of F4 after a new push | In Progress, without the mark | Leaves In Review for a commit nobody checked | command output | worker |
| F6 | The ticket of F1, put back in Backlog by hand while the pull request is open | Stays in Backlog on the next run | Moves it again on every run | command output | worker |
| F7 | A pull request of F1's kind, closed without a merge | No status change. Listed for the owner by number | Sets Backlog, Canceled or Done; never notices | command output | worker |
| F8 | The status script on pull requests with the id in the branch; at the start of the title; only later in the title; different ids in both | The first two match their ticket, the last two match none for a move | Takes any id in the title, as the script does now | automated test | CI |
| F9 | A dispatcher move while the timeline of `specs/ENG-59` is in use | One `status` line, actor `dispatcher`, in the same call | No line; a second call; actor `unknown` | command output, or reading if the timeline is not built yet | worker, reviewer |
| F18 | An unauthorized ticket that is In Progress, `PR` empty, with an open pull request | `PR` is filled and `Status` stays. Once finished, it goes to In Review | Only looks at tickets that have not started, so this one is never seen again | command output | worker |

## Negative cases

| Id | Input | Expected output | Wrong version it catches | Evidence type | Owner |
| --- | --- | --- | --- | --- | --- |
| F10 | A pull request from a fork, with a real ticket id in branch and title | It matches no ticket, and nothing is written | A stranger moves a ticket | automated test | CI |
| F11 | A ticket with `Writer` filled and a pull request in each state | Nothing is written. `Writer` is read again right before each write | Overwrites a running worker | command output for one state; reading for the rest | worker, reviewer |
| F12 | Two open pull requests for one ticket, `PR` empty | No match for a move. Both numbers are listed | Picks the newest | automated test for the match; reading for the list | CI, reviewer |
| F13 | An unauthorized ticket whose pull request fails CI, then one that needs a new review | Listed. No `Agent blocked`, no `PR status`, no worker, no change to the pull request | Treats it as a queue ticket | reading the skill's steps in order | reviewer |
| F14 | An open pull request for a ticket that is Rework, In Review, Merging, Done, Canceled or Duplicate, with `PR` empty | No opening move | Reopens a finished ticket | reading | reviewer |
| F15 | The script fails, or an id has no ticket | No status changes. The report says which | Reads silence as closed | reading; the script's error output | reviewer |
| F16 | An authorized ticket of Codex or Local with an open pull request | `PR status` as today, nothing else | Moves a ticket a Symphony worker may be on | reading | reviewer |
| F17 | `AGENTS.md`, `docs/workflow.md`, `docs/playbooks/tracker.md`, `docs/schema.md`, `docs/architecture.md` and the dispatch skill after the change | They agree on who sets each status. Everything in the Kept column of [spec.md](spec.md#the-rules-this-changes-and-keeps) still holds | One file still gives the old rule; a rule is loosened in passing | reading | reviewer |

## Needs judgment

- **Whether the board is current enough** when moves wait for a dispatcher run: the owner, after about a week. If not, D1 is asked again.
- **Whether leaving a closed pull request's ticket in place is noticed** in the dispatcher's report: the owner.
