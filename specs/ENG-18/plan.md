# Plan: the Tickets and Waves tabs

> Owner's test: can each step be reversed? Which tickets may run together? Which choices may the worker make?

## Work order

| Step | Ticket to create | Requirements | Can run alongside | How to reverse it |
| --- | --- | --- | --- | --- |
| 1 | Control room: tab bar, shared states and the `workstream` column | F6, F16, F20, F21 | none | Revert the pull request |
| 2 | Control room: the Tickets tab | F1 to F5, F7, F22, F23 | step 3 | Revert |
| 3 | Control room: the Waves tab | F7, F12 to F15, F17 to F20 | step 2 | Revert |
| 4 | Control room: bulk authorize, one Runner and Route for all selected (D2) | F8 to F11, F16 | step 3 | Revert; untick by hand |

## Write boundaries

All steps: `control-room/` only. Steps 2 and 3 each add their own files and touch shared ones (`model.ts`, `ControlRoom.tsx` or the tab bar, `style.css`) only to add to them. No change to `docs/schema.md` or to any Notion property.

## Dependencies

D1 to D8 are decided ([spec.md](spec.md#decisions)). Step 1 before the others; step 2 before step 4. ENG-16 and ENG-17 also change the block, so whichever lands second merges `main` first. No new package.

## Preferred method

Write the rules and their tests first, then the views. The worker may choose file names, component structure, styling, how the loop detection works, and whether to add screen tests. The worker may not change anything marked binding in [design.md](design.md).

## Risk

- **Bulk authorize writes the gate for many tickets at once.** Low likelihood with F8 to F11, wide effect. Accepted with D2 (b) by the owner, in the session, 2026-12-29.
- A stale list between selecting and confirming: covered by the re-check in F10, which a change in the same instant can still beat.
- Past 999 tickets the tabs are partial. They say so.

## Validation commands

In `control-room/`: `npm ci`, `npm test`, `npm run check`. At the root: `node scripts/check-links.mjs`. All exit 0.

## Release plan

The owner merges, deploys with the steps in `control-room/README.md`, maps `Workstream` in Data access, then opens Tickets and Waves and compares a few tickets with the database. With Show All, a Done ticket in the database is listed (F23).

## Added by the ENG-58 amendment

Create these only after the amendment is merged.

| Step | Ticket to create | Requirements | Can run alongside | How to reverse it |
| --- | --- | --- | --- | --- |
| 5 | Control room: the project picker, on Tickets and Waves | F24 to F35 | none | Revert and deploy |
| 6 | Control room: the project picker on Now | `specs/ENG-15/` F51 to F53 | none; after step 5 and after bulk authorize on Now is merged | Revert and deploy |

- **Write boundaries**: `control-room/` only. Until step 6 merges, Now ignores the picker, so deploy the two together.
- **Trial first**: step 5 begins by deploying the new declaration and confirming that the relation ids match the project rows (F25) and that the approval is asked once. If either fails, stop and return to D9.
- **Risk**: accepted by merging: the block reads the Projects rows, and a narrowed view hides work, which F52 counts. Unproven until the trial: the two points above, and `localStorage` in the frame.
- **Validation commands**: as above.

## Added by the ENG-95 amendment

One step, F54 to F57, in the pull request of the amendment itself.

- **Write boundaries**: `control-room/` only, besides this spec and `specs/ENG-15/spec.md`.
- **How to reverse it**: revert and deploy. The earlier picker does not know a list it finds in the browser, and shows All projects.
- **After the merge**: the owner deploys. No column to map and no access to approve.
- **Validation commands**: as above.

## Added by the ENG-96 amendment

One step, F58 to F63 with F24, F30 and F55 as changed, in the pull request of the amendment itself.

- **Write boundaries**: `control-room/` only, besides this spec.
- **How to reverse it**: revert and deploy. The choice kept in the browser is read by both versions.
- **After the merge**: the owner deploys, then looks at F62 and F63 in Notion and on a phone. No column to map and no access to approve.
- **Risk**: tried in the frame of the local dev shell, not in Notion's own, before the merge. If there a press outside the block does not take the focus from the frame, the list stays open until `Esc`, the button or a press inside the block.
- **Validation commands**: as above.
