# Plan: move every Linear ticket to Notion

> Owner's test: can each step be reversed? Which tickets may run together? Which choices may the worker make?

## Work order

Tickets are created only after this spec is merged, and only for steps that wait on nothing [still open](spec.md#still-open). No step below waits on one. Each step ends with something the owner reads before the next is authorized.

| Step | Ticket | Requirements | Order | How to reverse it |
| --- | --- | --- | --- | --- |
| 1 | **Done:** ENG-67. Revise the migration plan and the documents that depend on it | F9, F12, F18, F20 | first | Revert the pull request |
| 1b | **To create:** change the rule files for P6, and correct what P3 and the date properties made out of date | F12, F18, F32 | Can run alongside step 2. Merged before step 3 starts | Revert the pull request |
| 2 | **Open:** ENG-68. Build the script and try it on throwaway rows | F10, F11, F13, F14, F19, F21, F22, F24, F25, F27 (its automated test), F28, F29, F30; F23 if the work stops here | Merged, with the trial passed, before step 3 starts | Trash the trial rows |
| 3 | **To create:** add what the script still lacks for the dry run and the run, then make the dry run: count, build the record, report | F15, F17, F29, F33; F23 if the work stops here | After 1b and 2, alongside nothing | Delete the record; revert the pull request |
| 4 | **To create:** run and verify | F1 to F8, F16, F21, F23, F25, F26, F27, F29, F31 | After 3 is merged and the owner has approved the dry run, alongside nothing. Dispatchers for both trackers are stopped | [Rollback](design.md#rollback) |

F18 holds for every step.

**Once this amendment is merged, three tickets may be created: 1b, 3 and 4.** Ticket 3 is blocked by 1b and ENG-68, and ticket 4 by 3. Creating them starts nothing: the owner authorizes each one.

**Step 3 holds all the code that is left,** so that step 4 runs only code that was reviewed and merged. ENG-68 leaves out the source file from Linear, the report, the creation of project rows, the check of F31 and the command for the run. If the code that builds the record changes after the dry run, the dry run is made again before the owner approves it.

### What this means for ENG-68

- Every id it cites is unchanged, word for word ([checks.md](checks.md#what-eng-81-changed)). It changes no code and no test for this amendment.
- Its `Spec` and `Spec revision` move to the merged commit of this amendment, with the same ids. Until they do, its pin check stops it, because the spec folder changed.
- For the trial it needs only the token now. The date properties exist.
- Two sentences in `docs/migration-plan.md` on its branch go out of date: that the trial waits for two properties, and that project rows and the "From Linear" section wait for a rule. Whichever of 1b and ENG-68 is merged second corrects what is left of them.

### What the owner does by hand

Done already: the two date properties. The dispatcher added them on 2026-12-29, on the owner's word.

- **Now:** merges this amendment, which confirms P3; then authorizes 1b.
- **Before the trial of step 2:** creates the token for the two databases, puts it in the git-ignored file, reads its access back (Q11, F21), and unticks `Agent blocked` on ENG-68.
- **Before step 3:** merges 1b and step 2, reads the list of F29 for step 2, cancels NL-5 and NL-45 in Linear (Q12), and authorizes step 3.
- **Before step 4:** reads the dry run and approves it, merges step 3, adds the three new `Repo` options and the `Workstream` options, reads the token's access again (F21), reads the list of F29 for step 3, and authorizes step 4.
- **After step 4:** works through the re-authorization list, fills in the new project rows, reads the last list of F29, revokes the token, and deletes its file once the script has confirmed the refusal (F23).
- **If the work stops** at any point after the token was created, such as after the trial of step 2: revokes the token then, in the same way (F23).

## Write boundaries

- Step 1: the files in [design.md](design.md#what-the-documents-change-to), nothing else.
- Step 1b: the six files in [design.md](design.md#the-exception-for-project-rows), nothing else.
- Step 2: one new script and its tests under `scripts/`; the result of the trial in `docs/migration-plan.md`; trial rows in Tickets.
- Step 3: the script and its tests under `scripts/`, and the counts in `docs/migration-plan.md`. It writes nothing to Notion but its own ticket.
- Step 4: no committed file except counts in `docs/migration-plan.md` and the README status line. It writes to Tickets, and to Projects only what P6 allows.
- Off limits throughout: Linear, `control-room/`, native `ENG-n` tickets, and ticket pages outside the two databases.

## Dependencies

- The rule files (step 1b) before step 3, so that the record is built under the rule it has to meet, and before anything is written to Projects.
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
- `git grep -n -i "closed history" -- . ':!specs/ENG-57'` finds only decision log entries that say it no longer holds.

## Release plan

Steps 1 to 4 in order. After step 4 the owner opens one migrated project and reads a few closed tickets. Linear is kept as it is until the owner says otherwise.
