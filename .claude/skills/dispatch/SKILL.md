---
name: dispatch
description: Claude-only. Find authorized Notion tickets for this repo (Runner Claude, a Route set, Ready for Agent, Rework or In Progress, blockers closed) and launch up to N parallel background ticket-workers, each in its own worktree, on the model its Route selects. Use when asked to dispatch or run the queue.
argument-hint: "[max-workers, default 3]"
disable-model-invocation: true
---

# Dispatch ready tickets

Cap: `$ARGUMENTS` if given, else **3**. Lifecycle is in `docs/workflow.md`; Notion operations are in `docs/playbooks/tracker.md`.

1. `git fetch origin`. Remove worktrees whose PR is merged and which have no uncommitted work.
2. If `scripts/pr-status.mjs` exists, run it and act on each line: `merge-ready` sets the ticket to In Review, `closed` after a merge sets it to Done, `fix` or `answer` makes the ticket a rework candidate. Do not open CI logs or review threads here.
3. Run the queue query from `tracker.md` with this repo and runner `Claude`. Read the rows only; never fetch a ticket body.
   - **In Progress**: active only if a worker in this session is on it. One with no worker is a candidate to continue on its branch.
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
