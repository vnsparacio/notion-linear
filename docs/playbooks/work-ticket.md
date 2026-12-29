# Work ticket `<ENG-n>`

One ticket end to end: plan, branch, checks first, build, verify, PR, hand off. The ticket defines the scope. Notion operations are in `tracker.md`.

## 1. Load context

- Find and fetch the ticket: properties, body, `Blocked by`, `Parent`.
- If `Writer` names another run, stop and report. Never take over, however quiet that run is.
- If it is In Progress and `Agent status` says `PR ready`, or it is blocked and the owner has not answered, stop and report: it is waiting for CI, a review or the owner, not for a worker.
- If it is In Progress for any other reason, follow "Picking up an In Progress ticket" in `handoff.md` instead of starting fresh. A missing stop reason means the last run ended abruptly; use the recovery steps there.
- It must be `Authorized`, have a `Route`, be Ready for Agent, Rework or In Progress, and have every `Blocked by` ticket Done, Canceled or Duplicate. If not, stop and report. Do not fix the gate yourself.
- Read `AGENTS.md`, the project row's Vision section, and the files the ticket names.
- Claim it as described in `tracker.md`: read `Writer` and `Claim generation`, stop if another run holds the ticket, set both, and read them back. Then fill in the Workpad, with the plan under it: 3 to 6 bullets, and how you will verify each acceptance check.

From here on, re-read `Writer` and `Claim generation` before every write to the ticket and every push. If either changed, stop and report; write and push nothing more. This is a convention, not a lock, so it only works if you do it every time.

## 2. Branch

`git fetch origin && git switch -c eng-<n>-<slug> origin/main`. The branch name must contain the lowercase ticket id.

## 3. Checks first

Before building, turn each acceptance check into something you can run or observe.

- Code: a failing test committed on its own, before the implementation.
- UI: the ticket's demo click-path as an automated spec.
- Docs, skills and playbooks: the exact command or Notion call that shows the check holds.

Never weaken a check to make it pass.

## 4. Build

- Stay inside the ticket's scope and files.
- Out-of-scope discoveries become a follow-up ticket in Backlog, mentioned in the PR.
- Checkpoint as listed in `handoff.md`: push, and bring the Workpad up to date with verified facts.

## 5. Verify

- Run the validation the ticket and `AGENTS.md` name. Keep tool output small.
- For anything written to Notion, fetch it back and check each acceptance check against what is actually there.
- A step only the owner can do becomes an `owner-action:` checklist in the Workpad and the PR. Never claim it is done.

## 6. Ship and hand off

- Conventional commits, then `git fetch origin && git merge origin/main`, then check the claim and push.
- Open the PR with the template in `.github/pull_request_template.md`. Title `ENG-<n>: <ticket title>`. The body ends `Closes ENG-<n>`.
- Hand off for review as described in `tracker.md`, which also releases the claim, then stop. No waiting, no polling.
- Never push to a ticket that is In Review. More work goes through Rework.

## Never

Merge, push to `main`, tick `Authorized`, set `Runner` or `Route`, move a ticket to Ready for Agent or Done, create a Notion page without a parent, commit a secret or a Notion ID, or widen scope.

End with 2 lines at most: the PR link plus a status (`In Review`, `PR ready`, `owner-action`, or `blocked: <reason>`).
