# Plan: export the task list to CSV

> Owner's test: can each step be reversed? Which tickets may run together? Which choices may the worker make?

## Work order

| Step | Ticket to create | Requirements | Can run alongside | How to reverse it |
| --- | --- | --- | --- | --- |
| 1 | Add the CSV export endpoint | F2, F5 | None | Revert the PR. Nothing calls the endpoint yet |
| 2 | Add the Export CSV button | F1, F3, F4 | None, it needs step 1 | Revert the PR. The endpoint can stay |

## Write boundaries

- Step 1: the tasks API folder and its tests. The list query may be moved so both callers share it, but its results may not change.
- Step 2: the task list page and its tests.
- Off limits in both: the database schema, access rules and other pages.

## Dependencies

Step 2 waits for step 1. Nothing outside this plan.

## Preferred method

Write the failing test for each requirement first. The worker may choose the file name of the download, the internal function names, and whether to use an existing CSV helper. The worker may not change anything marked binding in [design.md](design.md).

## Risk

- **A very large list is slow.** Unlikely at today's size. It would show up as slow export requests. The owner is asked to accept this.
- **Moving the list query changes the list.** Unlikely. The existing list tests would fail.

## Validation commands

- `npm test`: every test passes, including the new ones for F2 and F5 (step 1) or F1, F3 and F4 (step 2).
- `npm run lint`: no errors.

## Release plan

Release step 1, then step 2. After step 2, export one filtered list in production and compare its row count with the list.
