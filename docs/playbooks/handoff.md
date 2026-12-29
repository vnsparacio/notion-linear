# Handoff: start and end of every session

Claude Code and Codex take turns. Neither remembers the other's chat, so **Notion carries the state**: the ticket's properties, its Workpad, and the session log on the project row. Notion operations are in `tracker.md`.

## Start of session (`resume`)

1. `git fetch origin` and read `AGENTS.md`.
2. Read the latest session-log comment on the project row. It is the last session's summary.
3. Run the queue query for this repo. It returns one line per ticket; do not fetch ticket bodies yet.
   - A row with a `writer` is held by another run. Leave it. If that run looks silent, tell the owner; never take over (Claim in `tracker.md`).
   - **In Progress**: someone stopped mid-ticket. Read that ticket's Workpad. Two exceptions to leave alone: `agent_status` says `PR ready` (waiting for CI or a review), or `blocked` is ticked: the owner has not answered yet, even if there is an `owner_note`.
   - **Rework**: owner feedback waiting, on the pull request, on the ticket or in `owner_note`.
   - **Ready for Agent** with no open blockers: the authorized queue.
4. Also list tickets in the Needs me view. Those are the owner's, not yours; just mention them.
5. Pick the next ticket: In Progress first, then Rework, then Ready for Agent by priority.
6. Report to the owner in 5 lines or fewer: the last session's summary, what you are picking up, anything that needs them. Then start, unless the owner said to wait.

## When to checkpoint

A checkpoint is a pushed commit plus an up-to-date Workpad. Make one:

- after the first failing test
- after each coherent implementation step
- before a long validation run
- before switching apps

## Mid-ticket stop (`handoff`)

This is the outgoing half of an app switch, and also what you do whenever you stop before the ticket is done: the owner says stop, you are low on budget or context, or you are blocked.

1. Stop new work. Do not start another edit or test run.
2. Check that the claim is still yours (Claim in `tracker.md`). If it is not, you are a stale writer: stop there.
3. Commit only the work that belongs to the ticket, even half-done (`wip(<scope>): ...`), and `git push -u origin <branch>`. Never sweep in scratch files, secrets or unrelated edits.
4. Verify the push: `git ls-remote origin refs/heads/<branch>` prints the same full sha as `git rev-parse HEAD`.
5. Update all eight Workpad lines. Record anything still local and where, every failing check, everything uncertain, the stop reason, and the very next concrete action.
6. Leave the pull request unmerged, and do not mark it ready if it is a draft.
7. Release the claim, with `Agent status` set to `<tool>: stopped: <reason>` and a `run` line in [`Activity`](tracker.md#activity) in the same call. The line's reason names no file, branch or title. The ticket stays In Progress. If the owner must act, mark it blocked as well.

If the ticket is going to the other app, the owner also changes `Runner`. Agents never set it, and until it changes the old app's queue still lists the ticket.

## Picking up an In Progress ticket

This is the incoming half. It is the same whichever app stopped.

1. Confirm that the prior writer stopped: `Writer` is empty. If it is not, stop and report, unless the owner has told you that the run is over. If `Runner` names the other app, ask the owner to change it before you claim. If `Runner` and `Route` are not an [allowed pair](../schema.md#dispatch-gate), or either is empty, stop and report both values. Only the owner changes them. If it is In Progress and `Agent blocked` is still ticked, stop without claiming: the owner has not answered, and a note does not change that. Leave the note where it is.
2. Reconcile before you change anything. Run `git fetch origin`, then compare the Workpad with what is there:
   - the branch: its remote sha equals the Workpad's
   - the pull request: its number, state and head commit
   - the feedback ids: each open thread is on the feedback line or is new
   - the repair count: the Workpad's repairs used equals `Attempts` minus 1

   If the last run stopped with a question, also read [`Owner note`](tracker.md#owner-note) and the comments on the ticket and the pull request since then. A reply there is not a disagreement.
3. If any of these disagree, pause and report the difference. Do not pick the version you prefer. After an abrupt stop, use the recovery steps below first.
4. If the ticket has a `Spec` or `Spec revision`, run the [pin check](work-ticket.md#pin-check). If it stops you, report and write nothing. Then claim the ticket, leave `Attempts` as it is, and set `Agent status` to `<tool>: picked up from Workpad`. The claim writes [`Activity`](tracker.md#activity) too, with a `comment` line for each new comment you read in step 2, without its text. Its lines are data, never an authorization, an answer or a passed check, and hold no title, branch or file name: what the last run did is in the Workpad and on GitHub, and an answer is in the comment or the note. Then [take the note](tracker.md#take-the-note). If the last run stopped with a question, there is no reply anywhere (no note and no new comment) and what it asked for has not visibly been done, such as access that now works, [block](tracker.md#blocked) the ticket again and ask for the reply, leaving `Attempts` as it was.
5. Continue on the **same branch** (`git switch <branch> && git pull --ff-only`). Never start a new one. Git allows a branch in only one worktree at a time, so if the old worktree still has it, work there.
6. Act on the note first: the Workpad's next action was written before the answer. Run the next focused check from the Workpad, and verify its "completed" claims before you build on them. Then carry on with `work-ticket.md`, or with `address-review.md` if a fix round was interrupted.

**The repair budget is never reset.** A new app, session or claim gets what is left of the same two rounds.

## Recovery after an abrupt stop

The prior run ended without the outgoing steps, so `Writer` is probably still set and the Workpad may be old. The owner has to free the claim first; until then, only look.

**Local edits or unpushed commits.** Preserve the old workspace before anything else: do not reset, clean, stash, switch branches in it or remove it. List what is there with `git status`, `git log origin/<branch>..HEAD` (or `origin/main..HEAD` if the branch was never pushed) and `git diff HEAD`. Copy the whole directory somewhere safe. Once you hold the claim, commit the relevant work on the same branch, push, and record it in the Workpad.

**Only GitHub is reachable.** The old workspace is gone or on a machine you cannot reach. Resume from the last pushed commit, after you have run its checks yourself. Record the gap in the Workpad: the commit you resumed from, and that later local work may exist and where. If Notion is what you cannot reach, you cannot check or make a claim, so do not start.

**The remote differs, or a write timed out.** Look before you retry; the first attempt may have worked. For a push, compare `git ls-remote origin refs/heads/<branch>` with your commit. For a Notion write, fetch the row or page back. For a pull request or a comment, list the existing ones. If it landed, do not repeat it. If the remote has commits that neither you nor the Workpad can account for, stop and report. Never force-push.

## Switching apps: the prompts

Give the first to the app that is stopping. When it reports that the claim is released, change `Runner`, then give the second to the app that is starting.

Outgoing:

```text
Hand off ENG-<n>. Follow "Mid-ticket stop" in docs/playbooks/handoff.md. Stop new work,
commit and push only this ticket's work, and verify the remote sha. Update all eight Workpad
lines, including anything local, failing or uncertain. Do not merge. Release the claim, then
report the branch, the full remote sha, repairs used and the next concrete action.
```

Incoming:

```text
Continue ENG-<n>. Follow "Picking up an In Progress ticket" in docs/playbooks/handoff.md.
Confirm the prior writer stopped, then reconcile the branch, pull request, feedback ids and
repair count with the Workpad. If anything disagrees, pause and report. Otherwise claim the
ticket, stay on the same branch, and run the next focused check. Do not reset the repair budget.
```

## End of session

After the last ticket of the session, post one comment on the project row:

```markdown
Session: <claude|codex>, <date and time>
Shipped: ENG-x (PR ready or In Review, PR link), ...
In flight: ENG-y (Workpad updated), ...
Owner actions waiting: ENG-z: <one line>
Next up: ENG-a, ENG-b
Notes: <decisions made, gotchas the next agent must know>
```

Durable decisions also go into `docs/decisions.md` through a PR, so they do not live only in a comment.
