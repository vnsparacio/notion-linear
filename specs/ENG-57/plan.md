# Plan: move every Linear ticket to Notion

> Owner's test: can each step be reversed? Which tickets may run together? Which choices may the worker make?

## Work order

Tickets are created only after this spec is merged, and only for steps that wait on nothing [still open](spec.md#still-open): step 1 and step 2 wait on nothing, and steps 3 and 4 wait on P3 and P5. Each step ends with something the owner reads before the next is authorized.

| Step | Ticket to create | Requirements | Can run alongside | How to reverse it |
| --- | --- | --- | --- | --- |
| 1 | Revise the migration plan and the documents that depend on it | F9, F12, F18, F20 | none | Revert the pull request |
| 2 | Build the script and try it on throwaway rows | F10, F11, F13, F14, F19, F21, F22, F24, F25, F27 (its automated test), F28, F29; F23 if the work stops here | none | Trash the trial rows |
| 3 | Dry run: count, build the record, report | F15, F17, F29; F23 if the work stops here | none | Delete the record |
| 4 | Run and verify | F1 to F8, F16, F21, F23, F25, F26, F27, F29 | none; dispatchers for both trackers are stopped | [Rollback](design.md#rollback) |

F18 holds for every step.

**Between the steps, the owner:**

- before step 2: adds the two date properties, creates the token for the two databases, puts it in the git-ignored file, and reads its access back (Q11, F21);
- before step 3: names the project rows and repositories (P3), answers P5, reads the list of F29 for step 2, and cancels NL-5 and NL-45 in Linear (Q12);
- before step 4: approves the dry run, adds the `Repo` and `Workstream` options, reads the token's access again (F21), and reads the list of F29 for step 3;
- after step 4: works through the re-authorization list, reads the last list of F29, revokes the token, and deletes its file once the script has confirmed the refusal (F23);
- if the work stops at any point after the token was created, such as after the trial of step 2: revokes the token then, in the same way (F23).

## Write boundaries

- Step 1: the files in [design.md](design.md#what-the-documents-change-to), nothing else.
- Step 2: one new script and its tests under `scripts/`; the result of the trial in `docs/migration-plan.md`; trial rows in Tickets.
- Steps 3 and 4: no committed file except counts in `docs/migration-plan.md` and the README status line. Step 4 writes to Tickets and Projects, and on a project page that already has text only the "From Linear" section.
- Off limits throughout: Linear, `control-room/`, native `ENG-n` tickets, and ticket pages outside the two databases.

## Dependencies

- P3 before step 3, as the owner chose. The dry run stops without it.
- P5 before step 3. The dry run stops on data with no rule (F15).
- The control room's project filter is not needed first, but 459 more rows make it more pressing.

## Preferred method

The worker may choose the script's language and layout, the form of the record, and the size of the final sample. The worker may not change anything marked binding in [design.md](design.md#constraints).

## Risk

| Risk | How likely, and how it shows | Accepted by the owner? |
| --- | --- | --- |
| Some formatting is lost for good | Likely. It is on the formatting list | Asked: D2 covers "a little" |
| The write method does not hold for long bodies | Unknown. The trial shows it | No: step 3 waits for the trial |
| An agent acts on an old comment | Low. The section says it is a record | Asked |
| `PR` on a migrated row starts something in Notion's GitHub connection | Unknown. The trial sets one | No: Q9 falls back to (b) |
| Linear changes between the dry run and the run | Low while nobody edits it. F16 and the final counts show it | Asked |

## Validation commands

- `node --test scripts/test/*.test.mjs` passes.
- `node scripts/check-links.mjs` reports no broken link.
- The ID search in `AGENTS.md`, Definition of done, finds nothing.
- `git grep -n -i "closed history"` finds only decision log entries that say it no longer holds.

## Release plan

Steps 1 to 4 in order. After step 4 the owner opens one migrated project and reads a few closed tickets. Linear is kept as it is until the owner says otherwise.
