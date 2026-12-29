# Plan: insights on the agent pipeline

> Owner's test: can each step be reversed? Which tickets may run together? Which choices may the worker make?

No ticket is created before the owner has merged this spec, and no id that rests on an open [decision](spec.md#decisions) is built before it is answered.

## Work order

| Step | Ticket to create | Requirements | Can run alongside | How to reverse it |
| --- | --- | --- | --- | --- |
| 1 | Pipeline insights: the report script and its playbook | F1 to F12 | Anything that does not change `AGENTS.md` | Revert the PR |

## Write boundaries

`scripts/insights.mjs` and its test and fixtures, `docs/playbooks/insights.md`, one row in `AGENTS.md`. Off limits: `control-room/`, every Notion property and view, the dispatch gate, `scripts/pr-status.mjs` beyond sharing code from `scripts/lib/`.

## Dependencies

- D1 to D6 answered.
- ENG-60 merged, for the form of a `gate` line (D6, option a). ENG-62 is not needed to build or test; until it is merged, authorized to merged reads "0 of m".
- ENG-57 need not be merged. Under D5 (a) its closed rows are not authorized.

Recommended route: standard.

## Preferred method

As in the design. The worker may choose differently on: the script's arguments, the layout of the report, and which code it shares. The worker may not change anything marked binding in [design.md](design.md).

## Risk

| Risk | How likely | How it is noticed |
| --- | --- | --- |
| **To accept:** authorized to merged is missing for every ticket merged before `Activity` is written | Certain | The "n of m" beside it |
| **To accept:** fix rounds are only as good as the `Attempts` that agents wrote | Now and then | Comparing with the pull request |
| The connector's query result is cut off as the list grows | Likely within weeks | F8. The playbook reads it in pages by `Ticket ID` |
| Figures from a few days of work are read as a trend | Likely at first | The counts beside each figure |

## Validation commands

- `node --test scripts/test/*.test.mjs`: all pass.
- `node scripts/check-links.mjs`: 0 broken links.
- The ID search in `AGENTS.md`: no Notion ID.

## Release plan

Merge. The owner says `insights` once, compares one route with what they remember, and says what is missing.
