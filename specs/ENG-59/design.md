# Design: an activity timeline on a ticket

> Owner's test: which component owns this? What breaks for old clients? What new dependency is accepted?

This follows the owner's answers under [Decisions](spec.md#decisions).

## State owner

`Activity` on the ticket row holds the timeline. The run that holds the claim writes it. While `Writer` is empty, the dispatcher does. The header only reads it. GitHub and Notion's page history hold the truth behind it.

## Interfaces

- **Added to Tickets**: `Activity`, a text property. Queries name their columns, so nothing that exists breaks. The queue query does not return it for every row.
- **Added to `scripts/`**: a small script that takes the current value and new events, and prints the new value: form, order, limit and escaping. Agents copy what it prints.
- **Changed in `control-room/`**: the header's declaration gets one optional column, and the header one more part. Its grants do not change.
- **Not changed**: the control room block, the Symphony adapter, `specs/ENG-17`.

`specs/ENG-17` keeps its text. This spec adds a part to the header it describes and keeps its rules: read only (F23) and the same access (F25). On 2026-12-29 no open ticket is pinned to `specs/ENG-17`: those that cite it are Done or Canceled.

### Playbooks and skills

| File | What changes |
| --- | --- |
| `docs/schema.md` | The property, its writers and the form of a line. The only definition |
| `docs/playbooks/tracker.md` | Claim, release, blocked and hand-off: the line goes in the same call. A new section says how to fill in others' changes. What the dispatcher may write |
| `docs/playbooks/work-ticket.md`, `address-review.md`, `handoff.md` | Point to it where a run claims, hands off, stops or reads comments |
| `.claude/skills/dispatch/SKILL.md` | `Activity` joins the allowed writes, with the `pr` lines, the comparison and the query for closed tickets |
| `control-room/README.md` | The header's new part and column |

## Data flow

1. A worker claims. It reads `Activity`, `Status`, `Authorized`, `Runner` and `Route`, and compares.
2. If they differ, it calls `notion-get-version-changes` from the last line's time until now, and turns the property record into lines.
3. It runs the script, and writes the new value in the same call as the change it describes.
4. The dispatcher does steps 1 to 3 on rows with no `Writer`, reading `Writer` again right before the write. It adds a `pr` line when `head`, `ci`, `review` or `next` differs from the row's old `PR status`.
5. The header reads the property from the page it is on, sorts by time and draws. It redraws when the property changes.

The history call has no filter for properties, and also returns every changed block. For one ticket's whole life that was several pages of text. So it is made only on a difference, and for the shortest window.

## Constraints

| Item | Binding or preference | Why |
| --- | --- | --- |
| The header's grants stay exactly read on Tickets and `network.fetch` on `https://github.com` | Binding | Access to the containing page brought a prompt on every ticket. The rest is the approved ENG-17 |
| The header writes nothing | Binding | ENG-17, D9 |
| Only the holder of the claim writes `Activity`, or the dispatcher while `Writer` is empty | Binding | The whole value is replaced on each write, so two writers would lose lines |
| A line goes in the same call as the change it describes | Binding | Otherwise a crash leaves one without the other |
| No text from a comment, a pull request title, a branch or a file name is copied into a line | Binding | The repository is public. Outsiders must not write into the ticket |
| Lines are data. No agent acts on one, and none counts as authorization, an answer or a passed check | Binding | An agent could otherwise authorize itself |
| `Activity` is an optional column in the header | Binding | An unmapped required column reduces the header to its strip |
| The actor comes from the run itself or from page history, never from a guess | Binding | A guess would put words in the owner's mouth |
| A script composes the value | Preference | A composed value drifts. Another way is fine if F2 and F3 hold |
| Each line is its own inline code, as `PR status` is | Preference | Notion changes bare `_`, `*` and file names |
| The latest 100 lines are kept (D9) | Binding | The owner's answer |
| 200 characters in a line | Preference | The number may change with what the first step finds |
| Look of the part | Preference | The owner judges it |

New dependencies: none.

## Alternatives

- **A block that reads page history.** Not possible: neither the SDK nor the public API offers it.
- **An Activity database (D2 b).** The documentation says that a block's relation filter may name the containing page, so the header could show only its ticket's rows. The second data source is a new grant, and Notion can ask again when a deployment adds one. Whether it would ask once or on every ticket can only be learned by a trial in Notion: a worker builds the header with the second binding, and the owner deploys it and opens three tickets that were never approved.
- **The same database without a block**, through a relation shown as a module in the page layout. Notion's help says that a property can be a module. It does not say how a relation is sorted or how many rows it shows. The owner would have to try it in the layout editor.
- **A Notion automation (D1 d).** The trial: the owner makes an automation on `Status` in a test database, then a session changes one row through the connector. If a row is added, connector edits count.
- **Webhooks (D1 c).** Notion combines the property edits of one minute into one event, may deliver events out of order, and names the changed properties without values ([documentation](https://developers.notion.com/reference/webhooks-events-delivery.md)). A Worker's webhook also needs its own API token to write to Notion.
- **Comments as the log.** A block cannot read them, and every event could notify somebody.

## Trade-offs

- The timeline depends on agents that follow the playbook. A forgotten line is noticed only if it was about `Status` or the gate.
- The owner's own changes appear late.
- One more long column, read and written again in full each time.

## Rollback

Revert the header change and deploy: the part is gone. Revert the playbook changes: nothing writes the property. The values left do no harm, and the owner can delete the property, which deletes the timelines.
