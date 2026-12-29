# Plan: checks and PR status on the ticket row, and the ticket header

> Owner's test: can each step be reversed? Which tickets may run together? Which choices may the worker make?

## Work order

| Step | Ticket to create | Requirements | Can run alongside | How to reverse it |
| --- | --- | --- | --- | --- |
| 1 | Print the `PR status` value from the status script | F3, F4, F20 | 3 | Revert the PR. Nothing reads the new form yet |
| 2 | Write `Checks` and `PR status`: schema, playbooks and the dispatch skill | F1, F2, F5, F13, F14, F19 | None, it needs step 1 | Revert the PR. The values left behind do no harm |
| 3 | Trial: a header with the lifecycle strip, as a layout module | F6, F12, F22 | 1 | Remove the module in the layout editor |
| 4 | The verdict, the evidence table, the run panel and the actions that exist today | F7, F8, F9, F10, F15, F16, F17, F18, F21, F23, F24 | None, it needs steps 2 and 3 | Revert the PR and deploy again |
| 5 | Answer and Send to rework in the header | F11 | None, it needs step 4 and the ENG-16 implementation | Revert the PR and deploy again |

**Step 3 is a gate.** The SDK's documentation says that Notion can ask for approval again when a block wants access to a different containing page. If that means a prompt on every ticket, F12 fails, and the header goes back to spec review before step 4.

## Write boundaries

- Step 1: `scripts/` only.
- Step 2: the files in the design's Playbooks and skills table, except `control-room/README.md`. In the live database, only the two new properties, on the owner's word (D5).
- Steps 3 to 5: `control-room/`. Rules may move to a shared file; the control room's behavior may not change.
- Off limits in all: `docs/symphony-notion-adapter.md` and the adapter itself (NL-49), the dispatch gate, the claim rule, who may merge, and the other properties of Tickets.

## Dependencies

- The owner has answered D1 to D6, so they block nothing. These ids rest on the answers: D1 F15, F16 and F24; D2 F5; D3 F2; D4 F14 and F24; D5 none, only who does it; D6 F12.
- The two properties exist in Notion before step 2 is verified (F1, F2, F5, F14, F19). An agent adds them through the connector, once the owner says so in a session (D5). A worker that finds them missing and does not have that word blocks the ticket and asks. Step 1's real write can use `Agent status` on its own ticket, as this spec's test did.
- The ENG-16 spec merged and built, for step 5 only.
- NL-49, in Linear, blocks no step. Only the follow-up below waits for it.
- The ENG-15 spec describes the control room that steps 3 to 5 share code with. If it is merged by then, its requirements hold.

## Follow-up after NL-49

Not a step of this plan, and no ticket yet. NL-49 settles how a worker that writes through the Symphony adapter claims and releases a ticket. After that, a new ticket amends this spec so that such a worker sets `Checks` in its releasing call, and updates the `notion_api` allowlist in `docs/symphony-notion-adapter.md` to match. If such a worker then sets `Writer`, the amendment also says whether F24 is still needed. The amendment needs the owner's approval like any other.

## Preferred method

Write the failing test for each automated check first. The worker may choose the option's name, file and function names, the header's look, and whether to use the local preview for F21. The worker may not change anything marked binding in [design.md](design.md).

## Risk

- **An approval prompt on every ticket.** Unknown until the trial. Step 3 is there to find out cheaply.
- **The dispatcher skips the write, or the worker miscounts.** Likely at some point, since both follow prose. It shows as an old age, or a tally that differs from the pull request. The owner is asked to accept this.
- **Facts are old when no dispatcher runs.** Certain at times. The age is always shown. The owner is asked to accept this.
- **The header reads as permission to merge.** Possible. The sentence says "your merge decision", and the button only opens the pull request.

## Validation commands

- Root: `node --test $(git ls-files -- 'scripts/*.test.mjs')` and `node scripts/check-links.mjs`. No failures.
- In `control-room/`: `npm ci`, `npm test`, `npm run check`. No failures.
- Rows marked command output: the calls made and the row read back, in the pull request.

## Release plan

1. Once the owner says so in a session, an agent adds the two properties through the connector and reads the schema back (D5).
2. Merge steps 1 and 2. After the next dispatcher run, compare one ticket's `PR status` with its pull request.
3. Merge step 3 and deploy. The owner places the module (D6) and does F12.
4. Merge step 4 and deploy. The owner opens one ticket in review and compares the header with the pull request.
5. Step 5, after ENG-16 is built.
