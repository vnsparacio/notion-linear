# Design: a ticket's status follows its pull request

> Owner's test: which component owns this? What breaks for old clients? What new dependency is accepted?

This follows the owner's answers under [Decisions](spec.md#decisions).

## State owner

GitHub holds the truth about the pull request. `Status` on the ticket row follows it. Before a merge the dispatcher makes the move, while `Writer` is empty; at the merge, Notion's GitHub connection does.

## Interfaces

- **`scripts/pr-status.mjs` and `scripts/lib/pr-evidence.mjs`**: they also read whether the pull request comes from a fork, and say which ticket it may move, if any. The status line and the `PR status` value keep their form.
- **`docs/playbooks/tracker.md`**: one more query, for this repository's tickets that are not authorized, have a `Runner` that is empty or Claude, have a `PR` and are not complete. The queue query and the gate do not change.
- **`.claude/skills/dispatch/SKILL.md`**: a line with no row is looked up by ticket id before it is reported. The opening move goes before the sorting table. Unauthorized rows get their own short list of actions. `PR` joins the allowed writes, only when empty.
- **`docs/schema.md`**: the `PR` row says that the dispatcher may fill it.
- **`docs/architecture.md`**: the Set by column for In Progress.
- **`AGENTS.md`, `docs/workflow.md`**: as listed in [spec.md](spec.md#the-rules-this-changes-and-keeps).

Nothing changes in Notion: no property, view, formula or setting. The control room needs no change. Its Now view lists In Review tickets whether or not they are authorized.

## Data flow

1. The dispatcher runs its queries, plus the new one, and then the status script.
2. For each open pull request that may move a ticket and has no row yet, it looks the ticket up by id. If `Runner` is Codex or Local, it writes nothing and lists the pull request.
3. Opening move: `Writer` empty, `Agent blocked` not ticked, `PR` empty, and `Status` is one of the four. One call sets `Status`, `PR` and `Agent status`. On an unauthorized ticket that is already In Progress, only `PR` is filled.
4. `Agent status` becomes `claude: PR ready; PR #<n> opened outside the queue`. The words `PR ready` keep a later run from taking the ticket for an interrupted one.
5. An authorized Claude ticket then follows its line as today. An unauthorized one follows it only for In Review, a new push and Done. Everything else is listed.
6. The merge sets Done through Notion. If it did not, the dispatcher does, as today.

## Constraints

| Item | Binding or preference | Why |
| --- | --- | --- |
| No write while `Writer` is filled; read again right before each write | Binding | The one-writer rule |
| No move sets Ready for Agent, Rework, Merging, Canceled or Duplicate, and none sets Done without a merge | Binding | `AGENTS.md` |
| In Review only by the rule the dispatcher uses today | Binding | It means finished |
| A pull request from a fork moves nothing | Binding | The repository is public |
| The opening move needs an empty `PR` and fills it in the same call | Binding | It happens once and never undoes the owner's own move |
| A ticket moved this way is never launched because of the move | Binding | Two workers on one ticket |
| An unauthorized ticket gets no worker, fix round, `Agent blocked` or `PR status` | Binding | The gate is the owner's. `PR status` is defined for authorized tickets |
| A ticket whose `Runner` is Codex or Local, authorized or not, is not moved, and its `PR` is not filled | Binding | The owner moves those (D3, D3b) |
| No write to a ticket with `Agent blocked` ticked, except as the dispatch skill does today | Binding | The owner has not answered yet |
| Notion's Opened, Review Requested and Approved settings stay off | Binding | Two movers with different rules |
| No text from a pull request's title, body or branch goes into Notion, apart from the number and the link | Binding | It is written by others |
| The script, not the agent, decides which ticket a pull request may move | Preference | Prose drifts. Another way is fine if F8, F10 and F12 hold |
| The wording of `Agent status` after `PR ready` | Preference | Only `PR ready` is read by a rule |

New dependencies: none.

## Alternatives

- **Notion's Opened setting (D1 b).** Not chosen. The trial, if D1 is ever asked again: note the present settings, set Opened to In Progress, then open pull requests for throwaway tickets that are in Backlog, Done, held by a `Writer`, and named only in a title, and read page history after each. The owner has to do the settings, because the connector cannot. The dispatcher change of F3 would still be needed.
- **A GitHub job (D1 c).** Not chosen. The Actions job runs on pull request events and writes through Notion's API. It needs a token that can edit Tickets, stored as a repository secret, and has to repeat the claim check and the finished rule outside the dispatcher.
- **The session that opens a pull request moves its own ticket.** Sessions mostly do set In Progress already. It does not cover a pull request opened by hand, or In Review.

## Trade-offs

- Moves are as old as the last dispatcher run.
- More rows for the dispatcher to read, one lookup for each pull request without a row.
- An unauthorized ticket can look like the others on the board. The report is the only place that says it is not authorized, apart from the ticket's own checkbox.

## Rollback

Revert the pull request. Tickets keep the status and `PR` they have, and the next moves are by hand again until the merge.
