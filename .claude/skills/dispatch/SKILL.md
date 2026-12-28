---
name: dispatch
description: Claude-only. Find authorized Notion tickets for this repo (Runner Claude, a Route set, Ready for Agent, Rework or In Progress, blockers closed) and launch up to N parallel background ticket-workers, each in its own worktree, on the model its Route selects. Use when asked to dispatch or run the queue.
argument-hint: "[max-workers, default 3]"
disable-model-invocation: true
---

# Dispatch ready tickets

Cap: `$ARGUMENTS` if given, else **3**. Lifecycle is in `docs/workflow.md`; Notion operations are in `docs/playbooks/tracker.md`.

1. `git fetch origin`. Remove worktrees whose PR is merged and which have no uncommitted work.
2. Run the queue query from `tracker.md` with this repo and runner `Claude`. Read the rows only; never fetch a ticket body. Then, if `scripts/pr-status.mjs` exists, check every pull request:
   - Write the tracker facts to `.scratch/tracker.json`, one entry per queue row, keyed by ticket id: `{"ENG-12": {"fixes": {"used": 1}, "writerActive": false, "transfer": false}}`. `used` is `Attempts` minus 1, never below 0. `writerActive` is true while a worker in this session is on the ticket. `transfer` is true while the ticket is being handed to another agent.
   - Run `node scripts/pr-status.mjs --tracker .scratch/tracker.json`. It lists open pull requests only, so run the query again for status `In Review`, add those rows to the facts, and run `--pr <n>` for each row whose `PR` is not in the list.
   - Act on each line's `next`. Do not open CI logs or review threads.

     | next | Action |
     | --- | --- |
     | `closed` | `reason=merged`: set the ticket to Done. `reason=closed` (not merged): list under "needs owner". Ignore a ticket that is already Done or Canceled |
     | `hold` | Nothing. Do not launch another worker |
     | `needs-human` | List under "needs owner" with the line's `reason` |
     | `fix` | Launch one fresh worker on `docs/playbooks/address-review.md`, within the slots in step 6, and put the line's `reason` in its prompt. For `reason=ci-failed`, also tell it that the feedback to address is the failing checks on the head commit (`gh pr checks <n>`), even with no open review comment. For an `In Review` ticket, or a line with no ticket, list under "needs owner" instead |
     | `wait` | Nothing this tick |
     | `verify` | Request the missing review once per head commit, then wait for the next tick: `gh pr ready <n> --undo && gh pr ready <n>`. The review runs only when a pull request is opened or marked ready, so this is how a new commit gets one. If either command fails or is refused, list under "needs owner" at once, and if only the first one ran, say the pull request was left in draft (its line now reads `hold reason=draft`). If the same head still says `verify` on a later tick after that, list under "needs owner" |
     | `merge-ready` | Set the ticket to In Review and show the head commit |

3. Sort the queue rows. A ticket with a line from step 2 follows that line: it is not also a candidate below, except that a Rework row is one whatever its line says, unless the line is `hold` or `closed`.
   - **In Progress**: active only if a worker in this session is on it. One with no worker and no open pull request is a candidate to continue on its branch.
   - **Rework**: rework candidates.
   - **Ready for Agent** with `open_blockers` = 0: new candidates.
4. List under "needs owner", and skip, any Ready for Agent row with `open_blockers` above 0, and any ticket whose `Attempts` has reached 3 (one build plus two fix rounds).
5. Order: In Progress continuations, then Rework, then priority (Urgent, High, Medium, Low).
6. Slots = cap minus workers this session already has running. Launch up to that many in one message:
   - `subagent_type: "ticket-worker"`, `isolation: "worktree"`, `run_in_background: true`
   - `model`: `"sonnet"` for Route `standard`, `"opus"` for Route `deep`
   - prompt: `Work Notion ticket ENG-<n> (<url>) following docs/playbooks/work-ticket.md.` For Rework: `... following docs/playbooks/address-review.md.`
   - description: `ENG-<n> <short title>`
7. Report only what changed: launched, finished (PR link plus status), needs owner. One line per event.

Never merge, never tick `Authorized`, never set `Runner` or `Route`, never move a ticket to Ready for Agent. When the queue is empty and no workers are running, finish with the end-of-session step in `docs/playbooks/handoff.md`.
