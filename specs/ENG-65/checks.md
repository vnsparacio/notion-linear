# Checks: a ticket's status follows its pull request

> Owner's test: would each check fail on a plausible wrong implementation? What still needs judgment?

Ids are permanent. Never renumber or reuse one. Mark a dropped requirement `withdrawn` and keep its row. Requirements and negative cases share one sequence.

Evidence type is one of: automated test, command output, screenshot or recording, owner's judgment. Owner is whoever produces or confirms the evidence: worker, CI, reviewer or owner.

Fixture: for tests, recorded pull request data. For live checks, throwaway tickets and small pull requests that the owner agrees to, in this repository. No other row is changed for a check. The dispatcher steps of a live check run in a session, one step at a time, with the calls listed.

The rows follow the owner's answers. [Dependencies](plan.md#dependencies) says which rows each answer sets.

## Requirements

| Id | Input | Expected output | Wrong version it catches | Evidence type | Owner |
| --- | --- | --- | --- | --- | --- |
| F1 | An unauthorized ticket in Backlog, `Runner` empty, and a ready pull request opened by hand. The dispatcher runs. Then the same with `Runner` Claude | `Status` In Progress and `PR` filled, in one call. The report says it was opened outside the queue and is not authorized | Looks at authorized tickets only; two calls | command output | worker |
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
| F19 | An unauthorized ticket in Backlog with `Runner` Codex, then one with Local, each with a pull request opened by hand. Also one In Progress whose `PR` is already filled and whose line is merge-ready | Nothing is written: `Status`, `PR`, `Agent status` and `PR status` stay as they were. The pull request is listed for the owner | Checks only `Authorized`, and moves another runner's ticket; the new query leaves out the `Runner` condition | command output for Codex in Backlog; reading for the rest | worker, reviewer |
| F20 | A ticket with `Agent blocked` ticked, `PR` empty and a pull request opened by hand: one authorized in Ready for Agent, one not authorized in Backlog | Nothing is written and no worker is launched. Once the owner unticks it, the next run makes the opening move | Makes the opening move before it looks at `Agent blocked`; unticks it | command output for one; reading for the other | worker, reviewer |
| F21 | The ticket of F1, with a made-up word in the pull request's title, another in its body and a third in its branch name. The opening move, In Review and the merge or close are all run | None of the three words is in any property the dispatcher wrote. Of the pull request, only its number and link are there | `Agent status` reads `PR #90: <title>`; the branch is copied to `Branch` | command output: the row searched for each word after each move; reading for moves not run | worker, reviewer |
| F22 | No dispatcher runs. A pull request is opened by hand for an unauthorized ticket in Backlog and left for 10 minutes. Separately, the page history of a ticket whose pull request was merged with no dispatcher run since, such as the ticket of step 1 | The first ticket's `Status` and `PR` have not changed. The second went to Done by the GitHub connection | Notion's Opened setting is on, or a job in GitHub moves tickets; the merge now waits for the dispatcher | command output: the row and the page history | worker |
| F23 | An authorized Claude ticket that is In Progress, `Writer` and `PR` empty, no `PR ready` in `Agent status`, with a pull request opened by hand | As today: a candidate to continue. No opening move, and `PR` is not filled by the dispatcher | Fills `PR` or adds `PR ready`, so a run that was really interrupted is never continued | reading the skill's steps in order | reviewer |

## Needs judgment

- **Whether Notion's Opened, Review Requested and Approved settings are off.** The owner, because the connector cannot read them. In Notion, open the settings of the `GitHub Pull Requests` property on Tickets and look at its Auto-update section: only Merged may have a status. When: before merging step 2 of the [plan](plan.md#work-order), and again if a ticket moves while no dispatcher has run. If that section is no longer there, the owner says so on the pull request. F22 then still shows whether Opened is on, and nothing shows the other two.
- **Whether the board is current enough** when moves wait for a dispatcher run: the owner, after about a week. If not, D1 is asked again.
- **Whether leaving a closed pull request's ticket in place is noticed** in the dispatcher's report: the owner.
