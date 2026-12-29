---
name: dispatch
description: Claude-only. Find authorized Notion tickets for this repo (Runner Claude with Route standard or deep, Ready for Agent, Rework or In Progress, blockers closed) and launch up to N parallel background ticket-workers, each in its own worktree, on the model its Route selects. Never launches a worker for a ticket whose Runner and Route are not an allowed pair. Use when asked to dispatch or run the queue.
argument-hint: "[max-workers, default 3; always 1 until the Notion pilot has passed]"
disable-model-invocation: true
---

# Dispatch ready tickets

Cap: `$ARGUMENTS` if given, else **3**. **Until the Notion pilot has passed, the cap is at most 1**, even if `$ARGUMENTS` is higher (D13 in the notion-linear decision log). Check on every run, before launching anything:

```bash
gh api -H 'Accept: application/vnd.github.raw' repos/vnsparacio/notion-linear/contents/docs/decisions.md
```

This prints the log on `main`. The pilot has passed only if the log has a heading in exactly this form, with any number:

```markdown
### D<n>. The Notion pilot passed
```

Do not infer a pass from anything else, such as other wording in the log or a ticket that is Done. When the cap is 1 because of this check, say which in the report:

- `pilot cap: not passed`: the log was read and has no such heading. Adding it to `docs/decisions.md` on `main` lifts the cap.
- `pilot cap: check failed: <error>`: the command was refused or failed, so whether the pilot passed is unknown. The owner has to allow or fix the command; until then the cap stays at 1 even after a pass.

Lifecycle is in `docs/workflow.md`; Notion operations are in `docs/playbooks/tracker.md`.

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
     | `fix` | Only a ticket whose queue row is in **Rework** gets a fix worker: the owner moving it there is what authorizes a fix round. It is a rework candidate in step 3, so launch it once, from step 6, on `docs/playbooks/address-review.md`, with the line's `reason` in its prompt. For `reason=ci-failed`, also tell it that the feedback to address is the failing checks on the head commit (`gh pr checks <n>`), even with no open review comment. A ticket with a row in any other status: list under "needs owner" with the number of unresolved threads and "move to Rework to authorize a fix round" (the number is `threads.unresolved` in `node scripts/pr-status.mjs --pr <n> --json --tracker .scratch/tracker.json`). A ticket with no row in either query, or a line with no ticket: never launch a worker, as its fix count is unknown; list under "needs owner" |
     | `wait` | Nothing this tick |
     | `verify` | `reason=review-missing` means the head commit has no `review` check run that reviewed anything (skipped runs do not count). Request one, then wait: `gh pr ready <n> --undo && gh pr ready <n>` (the review runs only when a pull request is opened or marked ready). GitHub is the only record of the request, so keep none: once a run exists for the head, the line reads `next=wait reason=review-running`, `reason=review-errored` or a later verdict, and nothing is toggled. If either command fails or is refused, list under "needs owner", and if only the first one ran, say the pull request was left in draft (its line now reads `hold reason=draft`). Any other `reason`: do not toggle, list under "needs owner" with it. A failed review run already exists (`review-errored`), and marking ready does not run CI (`ci-stale`) |
     | `merge-ready` | An **In Progress** ticket: set it to In Review and show the head commit. Otherwise show the head commit and leave the status alone. A Rework ticket stays in Rework: the owner may have commented where the line cannot see it, so it goes through step 3 |

3. Sort the queue rows. A ticket with a line from step 2 follows that line: it is not also a candidate below, except that a Rework row is one whatever its line says, unless the line is `hold`, `closed`, `wait` or `verify` (those get only their action from step 2 this tick).
   - **In Progress**: active only if a worker in this session is on it. One with no worker and no open pull request is a candidate to continue on its branch.
   - **Rework**: rework candidates.
   - **Ready for Agent** with `open_blockers` = 0: new candidates.
4. List under "needs owner", and skip, any Ready for Agent row with `open_blockers` above 0, and any ticket whose `Attempts` has reached 3 (one build plus two fix rounds).
   - Do the same with any row, in any status, whose `Route` is not `standard` or `deep`, including an empty one: Runner `Claude` allows no other ([allowed pairs](../../../docs/schema.md#dispatch-gate)). Give the `Route` as the reason. This overrides steps 2 and 3 for launching only; a step 2 action that launches nothing still applies.
   - The queue query already leaves these tickets out, so this catches a row that got through anyway. A ticket whose `Route` the owner changed to a disallowed one, even in Rework or In Progress, normally has no row: never launch it from memory or from its pull request.
5. Order: In Progress continuations, then Rework, then priority (Urgent, High, Medium, Low).
6. Slots = cap minus workers this session already has running, never below 0. With the pilot cap of 1, launch nothing while a worker is running. Launch up to that many in one message:
   - `subagent_type: "ticket-worker"`, `isolation: "worktree"`, `run_in_background: true`
   - `model`: `"sonnet"` for Route `standard`, `"opus"` for Route `deep`. No other `Route` has a model: do not pick one or fall back to a default, skip the ticket as in step 4
   - prompt: `Work Notion ticket ENG-<n> (<url>) following docs/playbooks/work-ticket.md.` For Rework: `... following docs/playbooks/address-review.md.`
   - description: `ENG-<n> <short title>`
7. Report only what changed: launched, finished (PR link plus status), needs owner. One line per event, plus the `pilot cap` line when that cap applies.

Never merge, never tick `Authorized`, never set `Runner` or `Route`, never move a ticket to Ready for Agent. When the queue is empty and no workers are running, finish with the end-of-session step in `docs/playbooks/handoff.md`.
