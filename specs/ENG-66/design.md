# Design: insights on the agent pipeline

> Owner's test: which component owns this? What breaks for old clients? What new dependency is accepted?

This follows the recommended answers to [D1 to D6](spec.md#decisions), which are open.

## State owner

Nothing new holds state. The ticket rows and GitHub hold the truth. The report only reads them and is gone when the session ends.

## Interfaces

| Added | What it is |
| --- | --- |
| `scripts/insights.mjs` | Takes the ticket query result as a file, reads pull requests with `gh`, prints the report |
| `docs/playbooks/insights.md` | The one query, how to run the script, and that nothing is written |
| A row in the command table of `AGENTS.md` | `insights` |

Nothing existing changes, so no old client is affected.

## Data flow

1. The owner says `insights`.
2. The agent queries Tickets joined with Projects, rows with `Authorized` ticked: `Ticket ID`, `Status`, `Route`, `Runner`, `Type`, project name, `Attempts`, `PR`, `Activity`. It saves the result as returned under `.scratch/`.
3. The script reads that file and `gh pr list --state all`.
4. It matches each ticket's `PR` to a pull request, computes and prints.
5. The agent shows the output as printed.

## Constraints

| Item | Binding or preference | Why |
| --- | --- | --- |
| It writes nothing to Notion or GitHub, and no report is committed | Binding | The owner wants Notion uncluttered, and the repository is public |
| A merge time comes from GitHub, for the pull request in `PR` | Binding | `Updated` and the dispatcher's lines are later than the merge |
| A missing time is never replaced by another one | Binding | A substitute looks like a measurement |
| Every figure shows how many tickets it rests on | Binding | A median of two is not a median of thirty |
| A partial read gives no report | Binding | A partial count looks complete |
| The agent copies the output and computes no figure itself | Binding | Hand counts drift |
| Median and longest, in hours to one decimal | Preference | One slow ticket would pull an average far |
| No dependency beyond Node and `gh`, as `pr-status.mjs` | Preference | Nothing to install |
| A `--since <date>` filter on the merge time | Preference | Useful after a change of route or cap; not required |

New dependencies: none.

## What it relies on from `Activity`

`specs/ENG-59` defines the line `<UTC time> | <actor> | gate | Authorized: yes, ...`, and `docs/schema.md` will hold the form once ENG-60 is merged. A line marked "noticed" has no true time. A value that says lines were dropped may have lost the first authorization. The `pr` line's time is when the dispatcher read GitHub, so it is not used.

## Alternatives

The other places to show it, and other sources for the authorization time, are the options of D3 and D4. A chart view can be added later without undoing this.

## Trade-offs

- Not visible at a glance, and no trend over time beyond merged per week and `--since`.
- `Route`, `Runner` and `Type` are the latest values. A route changed between rounds counts under the last one.
- `Attempts` above the cap, which the owner allowed on some tickets, shows as 3+.
- Authorized to merged stays thin until many tickets have been worked with `Activity`.

## Rollback

Revert the pull request. No data was written.
