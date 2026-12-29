# Design: checks and PR status on the ticket row, and the ticket header

> Owner's test: which component owns this? What breaks for old clients? What new dependency is accepted?

## State owner

- **GitHub** holds the truth about the pull request. `PR status` is a copy with a time on it.
- **The Workpad and the pull request** hold the result of each check. `Checks` is a summary of them.
- **The ticket row** holds both copies. One writer each: the worker for `Checks`, if it writes through the connector, and the dispatcher for `PR status`.
- **The header** holds nothing. It reads the row and makes the owner's writes.

## Interfaces

- **Added to Tickets**: `Checks` and `PR status`, both text. An agent adds them through the connector, once the owner says so in a session (D5). Queries name their columns, so nothing that exists breaks.
- **Added to `scripts/pr-status.mjs`**: an output form that prints the `PR status` value. The current line and `--json` do not change.
- **Added to the Worker in `control-room/`**: a second block, the ticket header. The control room block does not change.
- **Access the header asks for**: read on Tickets, and `github.com` for the pull request link. With D9 (b), also update on Tickets. It no longer asks for read and update on the page that contains it (F25).

**How it reads its ticket.** As the trial does: it follows the containing page and finds each column through the Tickets binding. Only the grants change. It cannot look its ticket up in a query instead, because the SDK gives no ID for the containing page: only [other kinds of reference](https://developers.notion.com/custom-blocks/reference/pages.md#page-targets) carry one. Whether the Tickets grant covers the read is what the second trial finds out.

### Playbooks and skills

| File | Step that changes |
| --- | --- |
| `docs/schema.md` | Agent bookkeeping: the two properties, their writers and their forms. The only place that defines the forms |
| `docs/playbooks/work-ticket.md` | Step 5, Verify: count the tally from the lines recorded for each id |
| `docs/playbooks/tracker.md` | Hand off for review: `Checks` joins the properties set in the releasing call. Queue: the query also returns `PR status`, to compare with. Claim: `PR status` joins what the dispatcher may write |
| `docs/playbooks/address-review.md` | Step 8: the tally is written again for the new head. If nothing was pushed, it is left alone |
| `.claude/skills/dispatch/SKILL.md` | Introduction: the list of allowed writes. Step 3: print the value. Step 5: write it with the row's other changes. Step 2: also read the authorized tickets of the other runners that have a pull request, and write only `PR status` on them (D4) |
| `control-room/README.md` | The second block, its columns and how the owner places it |

`docs/symphony-notion-adapter.md` does not change here. Its `notion_api` tool may not write `Writer` or `Claim generation`, so a worker that uses it cannot set `Checks` in the call that releases the claim. How such a worker claims and releases is NL-49. The follow-up is in [plan.md](plan.md#follow-up-after-nl-49).

`handoff.md` does not change: a mid-ticket stop writes no tally, and the older one shows as being for an older commit. `review.md` and `spec.md` do not change either.

## Data flow

1. The worker runs its checks on the head commit and records a line for each id, as today.
2. At hand-off, a worker that writes through the connector sets `Checks` in the call that releases the claim.
3. The dispatcher runs the script with the tracker facts, as today, and gets the `PR status` value too.
4. If the value differs from the row's, ignoring `checked`, it reads `Writer` again and writes, together with any status change. On another runner's ticket it writes the value alone.
5. The header follows the page it is on and redraws when a property changes.
6. With D9 (b), a button makes one update to that page.

A merge sets Done through Notion's GitHub connection within seconds, and the ticket then leaves the queue. So the last `PR status` is usually from before the merge. The verdict for a closed ticket says so.

## Constraints

| Item | Binding or preference | Why |
| --- | --- | --- |
| The script prints the whole `PR status` value and the dispatcher copies it | Binding | A line composed by a model drifts, and the header has to parse it |
| `PR status` is written as inline code, with any backtick in it escaped | Binding | Otherwise Notion eats `_` and `*` in paths, and turns a name such as `AGENTS.md` into a link |
| `reason` is the last field, and paths stay quoted as `show()` does today | Binding | Anyone can open a pull request, so a path must not be able to forge a field |
| A worker that writes through the connector sets `Checks` in the call that releases the claim. No other worker writes `Checks` in this version | Binding | After the release the worker may not write. The `notion_api` tool cannot release a claim (NL-49) |
| The dispatcher never writes to a row with a `Writer` | Binding | The claim rule, unchanged |
| The header does not decide what "owner review" is. It uses `Status` and the `In Review at` mark | Binding | The dispatch skill holds that rule; a copy would drift |
| The gate, the allowed pairs and the triage moves are the control room's code, shared | Binding | Two gates would drift |
| No fact is shown as passed for another commit or during a run | Binding | The header must not make a case that is not true |
| A run is known from `Writer`; on a ticket whose `Runner` is not Claude, a status of Rework or In Progress counts as a run too | Binding | A worker that Symphony starts cannot set `Writer` (NL-49), and `PR status` is written on its tickets (D4) |
| The header asks for no access to `containing_page` or `workspace` (D7, open) | Binding | The first probably causes the prompt on every ticket. The second opens every page the owner can read |
| The header asks for no update access to Tickets as a whole. **D9, open:** with (b) this item is replaced by "a button writes only to the page the header is on" (F26) | Binding | It changes only the page it is on |
| Pure rules in one file, tested without Notion or React | Preference | As `model.ts` does now |
| The 1,500 character limit | Preference | Short enough to read, with room for many paths. Another limit is fine if a real write passes |
| Layout, colors and icons of the header | Preference | The owner judges the result |

New dependencies: none.

## Alternatives

- **One property for both facts.** Rejected: two writers for one value, at different times.
- **Numbers instead of text for the tally.** Sortable, but the commit and the failed ids would need three more properties.
- **Plain words in `PR status`.** Easier to read in a table, but the header would have to guess the facts back from prose. The header does the wording.
- **The header reads GitHub itself.** Rejected: it would need a token in the browser, or be limited to public repositories.
- **A relation from each ticket to itself, so that a query can find the row.** Rejected: a filter can match rows related to the containing page, but every ticket would need that relation kept by someone.
- **One approval for everybody, in the workspace settings.** Not found. The documentation read has a workspace list for network domains, and none for page access.
- **An inline block on each ticket.** Rejected in D6. Each ticket would also still be a different containing page.
- **A formula for the header's sentence.** Rejected: the block gets only stored text for a formula, and the connector gets none.

## Trade-offs

- The facts are as old as the last dispatcher run. With no dispatcher running, the header shows its last reading and the age.
- The worker reports its own checks. The review and the script's own rules remain the control on that.
- A finished Codex or Local ticket reads "An agent may be working on this" until the owner moves it to In Review. The header cannot tell it from one with a run.
- Tickets worked through Symphony have no `Checks` until NL-49 is settled and the follow-up is done.
- Another two columns in a table that has many. They can be hidden in every view.

## Rollback

Remove the module in the layout editor: every ticket page is as before. [plan.md](plan.md#if-the-header-is-dropped) has the steps for dropping the header for good. Revert the playbook changes: nothing writes the properties. The values left on tickets do no harm, and the owner can delete the two properties.
