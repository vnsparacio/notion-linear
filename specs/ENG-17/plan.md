# Plan: checks and PR status on the ticket row, and the ticket header

> Owner's test: can each step be reversed? Which tickets may run together? Which choices may the worker make?

## Work order

Steps 1 to 3 are merged. Step 3's trial failed F12, so step 3b tries again (D7). Step 5 is dropped (D9).

| Step | Ticket to create | Requirements | Can run alongside | How to reverse it |
| --- | --- | --- | --- | --- |
| 1 | Print the `PR status` value from the status script | F3, F4, F20 | 3 | Revert the PR. Nothing reads the new form yet |
| 2 | Write `Checks` and `PR status`: schema, playbooks and the dispatch skill | F1, F2, F5, F13, F14, F19 | None, it needs step 1 | Revert the PR. The values left behind do no harm |
| 3 | Trial: a header with the lifecycle strip, as a layout module | F6, F12, F22 | 1 | Remove the module in the layout editor |
| 3b | Second trial: the same strip, without the `containing_page` grants | F6, F12, F22, F25 | None in `control-room/` | Remove the module in the layout editor |
| 4 | The verdict, the evidence table and the run panel | F7, F8, F9, F15, F16, F17, F18, F23, F24, F25 | None, it needs steps 2 and 3b | Revert the PR and deploy again |
| 5 | Dropped (D9). It was Answer and Send to rework in the header | None. F11 is withdrawn | | |

**Step 3b is a gate.** Only a trial in Notion can show whether the prompt is gone, because nothing outside Notion shows approvals.

- **A worker** changes the grants in `control-room/src/index.ts` and the Access lines in `control-room/README.md`, and nothing in the header's code. The grants are the ones the finished header will use (F25). The worker also runs F6 and F22 again.
- **The owner** merges and deploys, then does F12. If Notion asks again, the owner notes what the request lists and on which ticket. That tells apart the Tickets access, the page and `github.com`.
- **Pass:** step 4 may start. **Fail,** because Notion still asks, or because the header says "This ticket cannot be read.": step 4 does not start, and [the content moves to the control room](#if-the-second-trial-fails).

Before that, with no deploy: the owner can open "Review access" on a ticket not approved yet and note what it lists. If only the page is listed, the cause is all but confirmed. If everything is listed, it says nothing either way.

### Tickets

Once this amendment is merged, in this order:

| Order | Ticket | What happens to it |
| --- | --- | --- |
| 1 | New: second trial (step 3b) | Created from this plan, pinned to the merged commit |
| 2 | ENG-45 (step 4) | Rewritten and renamed without the actions, with the ids of step 4, pinned to the merged commit, and blocked by the second trial |
| | ENG-46 (step 5) | The owner cancels it |

On 2026-12-29 ENG-45 and ENG-46 were in Backlog and not authorized. They stay so until then. After the merge the pin check also stops them on the old text, because this folder has changed.

### If the second trial fails

Only then, these two tickets, in either order. The owner also cancels ENG-45.

- **A new spec ticket** moves the content to the control room (D8). It amends this spec too: it marks the header's ids `withdrawn` and says which rules it keeps.
- **A small ticket** removes `control-room/blocks/ticket-header/`, its declaration, its test, its lines in `package.json` and its section in `control-room/README.md`. The owner removes the module in the layout editor, which ends the prompts, and deploys after the merge. Whether Notion then removes the block's definition was not found in its documentation. Without a module it shows nowhere.

Until the second trial, the module can stay where it is. If the owner removes it to end the prompts now, it has to be placed, and `Status` mapped, again.

## Write boundaries

- Step 1: `scripts/` only.
- Step 2: the files in the design's Playbooks and skills table, except `control-room/README.md`. In the live database, only the two new properties, on the owner's word (D5).
- Step 3b: `control-room/src/index.ts` and `control-room/README.md`.
- Step 4: `control-room/`. Rules may move to a shared file; the control room's behavior may not change.
- Off limits in all: `docs/symphony-notion-adapter.md` and the adapter itself (NL-49), the dispatch gate, the claim rule, who may merge, and the other properties of Tickets.

## Dependencies

- The owner has answered D1 to D6, so they block nothing. These ids rest on the answers: D1 F15, F16 and F24; D2 F5; D3 F2; D4 F14 and F24; D5 none, only who does it; D6 F12.
- D7 to D9 are answered too, and block nothing. These ids rest on them: D7 F12 and F25; D8 none, only what follows a failure; D9 F10, F11, F21, F23, F25 and F26.
- The two properties exist in Notion before step 2 is verified (F1, F2, F5, F14, F19). An agent adds them through the connector, once the owner says so in a session (D5). A worker that finds them missing and does not have that word blocks the ticket and asks. Step 1's real write can use `Agent status` on its own ticket, as this spec's test did.
- Tickets that change `control-room/` run one after another, so steps 3b and 4 wait for any that is under way.
- NL-49, in Linear, blocks no step. Only the follow-up below waits for it.
- The ENG-15 spec describes the control room that steps 3b and 4 share code with. If it is merged by then, its requirements hold.

## Follow-up after NL-49

Not a step of this plan, and no ticket yet. NL-49 settles how a worker that writes through the Symphony adapter claims and releases a ticket. After that, a new ticket amends this spec so that such a worker sets `Checks` in its releasing call, and updates the `notion_api` allowlist in `docs/symphony-notion-adapter.md` to match. If such a worker then sets `Writer`, the amendment also says whether F24 is still needed. The amendment needs the owner's approval like any other.

## Preferred method

Write the failing test for each automated check first. The worker may choose the option's name, file and function names and the header's look. The worker may not change anything marked binding in [design.md](design.md).

## Risk

- **An approval prompt on every ticket.** It happened in the first trial. It may happen again in the second, because the cause is an inference. Step 3b finds out before step 4 is built.
- **No prompt, but the header cannot read its ticket.** Possible, for the reason in [design.md](design.md#interfaces). Step 3b shows it.
- **The dispatcher skips the write, or the worker miscounts.** Likely at some point, since both follow prose. It shows as an old age, or a tally that differs from the pull request. The owner is asked to accept this.
- **Facts are old when no dispatcher runs.** Certain at times. The age is always shown. The owner is asked to accept this.
- **The header reads as permission to merge.** Possible. The sentence says "your merge decision", and the header has no buttons.

## Validation commands

- Root: `node --test $(git ls-files -- 'scripts/*.test.mjs')` and `node scripts/check-links.mjs`. No failures.
- In `control-room/`: `npm ci`, `npm test`, `npm run check`. No failures.
- Rows marked command output: the calls made and the row read back, in the pull request.

## Release plan

1. Once the owner says so in a session, an agent adds the two properties through the connector and reads the schema back (D5).
2. Merge steps 1 and 2. After the next dispatcher run, compare one ticket's `PR status` with its pull request.
3. Done: step 3 merged and deployed, the module placed (D6), F12 failed.
4. Merge step 3b and deploy. The owner does F12 again.
5. Merge step 4 and deploy. The owner opens one ticket in review and compares the header with the pull request.
