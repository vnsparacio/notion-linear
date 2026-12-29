# Plan: an activity timeline on a ticket

> Owner's test: can each step be reversed? Which tickets may run together? Which choices may the worker make?

No ticket is created before the owner has merged this spec.

## Work order

| Step | Ticket to create | Requirements | Can run alongside | How to reverse it |
| --- | --- | --- | --- | --- |
| 1 | The `Activity` property, its form and the script that composes it | F1, F2, F3, F12, F17, F19 | Anything outside `scripts/` and `docs/schema.md` | Revert the PR. Delete the property |
| 2 | Playbooks and the dispatch skill write `Activity` | F4, F5, F6, F7, F8, F13, F16, F18, F20 | 3 | Revert the PR. The values left do no harm |
| 3 | The Activity part of the ticket header | F9, F10, F11, F14, F15 | 2, but no other ticket in `control-room/` | Revert the PR and deploy again |

**F1 is a gate.** It is the first thing step 1 does, on its own ticket. If the connector does not keep the lines, steps 2 and 3 do not start, and D2 goes back to the owner. What the block receives is only known in Notion, at F11.

Recommended routes: `standard` for 1 and 3, `deep` for 2, because it changes the claim and dispatch steps.

## Write boundaries

- Step 1: `scripts/`, `docs/schema.md`. In Notion, the one new property, on the owner's word (D8), and values on its own ticket.
- Step 2: the playbooks and the skill named in [design.md](design.md#playbooks-and-skills).
- Step 3: the header's folder, declaration, tests and README section in `control-room/`.
- Off limits: the control room block, the dispatch gate, who may claim, authorize or merge, the Symphony adapter, `specs/ENG-17`.

## Dependencies

- The owner has answered D1 to D9, so they block nothing. These ids rest on the answers: D1 and D2 every id; D3 F9, F10, F11, F14 and F15; D4 F5, F12 and F13; D5 F8; D6 F9; D7 none, because nothing is filled in; D8 none, only who adds the property; D9 F1 and F19.
- The property exists in Notion before F1 runs. An agent adds it once the owner says so in a session (D8). A worker that finds it missing and does not have that word blocks the ticket and asks.
- Steps 2 and 3 need step 1.
- Step 3 waits for any other open ticket in `control-room/`, such as ENG-43.
- ENG-57 owns Linear's history. If it wants to put that history in `Activity`, it follows this form.

## Preferred method

As in the design. The worker may choose differently on: the script's name and arguments, how lines are parsed, the look of the part, and the longest line. The worker may not change anything marked binding in [design.md](design.md).

## Risk

| Risk | How likely | How it is noticed |
| --- | --- | --- |
| **To accept:** the timeline has gaps, because an agent forgot a line or changes canceled out between two looks | Likely, now and then | Comparing with page history |
| **To accept:** the owner's own changes appear only at the next agent run | Certain | By design |
| **To accept:** lines past the limit are gone from the ticket | Rare | The notice in the first line |
| The connector or the block does not keep a long value | Unknown | F1, F11 |
| Notion asks for access again after the deploy | Once is possible. On every ticket is not expected, because the grants stay the same | F11. If it does, step 3 is reverted |
| Longer dispatcher runs, from the comparison and the history calls | Certain, small if calls are made only on a difference | The length of a run |

## Validation commands

- `node --test scripts/test/*.test.mjs`: all pass.
- In `control-room/`: `npm ci`, `npm test`, `npm run check`: all pass.
- `node scripts/check-links.mjs`: 0 broken links.
- The ID search in `AGENTS.md`: no Notion ID.

## Release plan

1. Merge step 1. The property exists, and is empty except on that ticket.
2. Merge step 2. Lines appear on tickets worked from then on, readable as raw text.
3. Merge step 3. The owner or a session on the owner's word deploys, and the owner maps the column and does F11.
4. After the first ticket from claim to merge, the owner compares its timeline with what happened.
