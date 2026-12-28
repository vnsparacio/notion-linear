# Handoff: start and end of every session

Claude Code and Codex take turns. Neither remembers the other's chat, so **Notion carries the state**: the ticket's properties, its Workpad, and the session log on the project row. Notion operations are in `tracker.md`.

## Start of session (`resume`)

1. `git fetch origin` and read `AGENTS.md`.
2. Read the latest session-log comment on the project row. It is the last session's summary.
3. Run the queue query for this repo. It returns one line per ticket; do not fetch ticket bodies yet.
   - **In Progress**: someone stopped mid-ticket. Read that ticket's Workpad.
   - **Rework**: owner feedback waiting.
   - **Ready for Agent** with no open blockers: the authorized queue.
4. Also list tickets in the Needs me view. Those are the owner's, not yours; just mention them.
5. Pick the next ticket: In Progress first, then Rework, then Ready for Agent by priority.
6. Report to the owner in 5 lines or fewer: the last session's summary, what you are picking up, anything that needs them. Then start, unless the owner said to wait.

## Picking up an In Progress ticket

- Check out the **same branch** named in the Workpad (`git switch <branch> && git pull`). Do not start a new branch.
- Set `Agent status` to `<tool>: picked up from Workpad`.
- Trust the Workpad's next steps, but verify its "done" claims against the repo before building on them.

## Mid-ticket stop (`handoff`)

When you stop before the ticket is done: the owner says stop, you are low on budget or context, or you are blocked.

1. Commit everything, even half-done (`wip(<scope>): ...`), and `git push -u origin <branch>`.
2. Update the Workpad: branch and short sha, verified progress, the very next concrete step, and the stop reason.
3. Set `Agent status` to `<tool>: stopped: <reason>`. The ticket stays In Progress. If the owner must act, mark it blocked as well.

## End of session

After the last ticket of the session, post one comment on the project row:

```markdown
Session: <claude|codex>, <date and time>
Shipped: ENG-x (In Review, PR link), ...
In flight: ENG-y (Workpad updated), ...
Owner actions waiting: ENG-z: <one line>
Next up: ENG-a, ENG-b
Notes: <decisions made, gotchas the next agent must know>
```

Durable decisions also go into `docs/decisions.md` through a PR, so they do not live only in a comment.
