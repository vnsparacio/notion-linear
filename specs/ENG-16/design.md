# Design: answer a blocked agent, and send work back, from the control room

> Owner's test: which component owns this? What breaks for old clients? What new dependency is accepted?

## State owner

The ticket's row in Notion. `Owner note` holds at most one unread message from the owner to the next worker.

| Who | May do |
| --- | --- |
| The owner, in the block or in Notion | Write, change or delete it at any time |
| The worker that holds the claim | Read it, copy it to the Workpad, then clear it. Never write text in it |
| The dispatcher | Read it, to report a note that no worker will read |
| Reviewers and the CI review job | Nothing. They judge the pull request, not the note |

The release is still `Agent blocked` or `Status`, never the note. After it is read, the Workpad holds the record.

**The note has no proof of who wrote it.** Anyone who can edit the ticket can fill it in, and agents use the owner's account. So it counts as feedback on the ticket's approved scope, with the same standing as a comment. A request in it to merge, authorize or widen the scope is not followed.

## Interfaces

**Added property:** `Owner note` on Tickets, type Text. No default. Existing rows are empty, which means "no note". A session adds it to the live database through the connector, on the owner's word in that session (Q4). The owner then connects the column in the block's settings.

**The block** gets the key `ownerNote` (`rich_text`) in its manifest, `control-room/src/index.ts`. Each action is one `updateByKey` call with exactly these properties:

```ts
// Answer
{ ownerNote: { type: "rich_text", richText: [{ plainText: note }] },
  agentBlocked: { type: "checkbox", checkbox: false } }

// Send to rework
{ ownerNote: { type: "rich_text", richText: [{ plainText: note }] },
  status: { type: "status", status: { name: "Rework" } } }
```

An empty note is `richText: []`, still in the same call. Only Send to rework may send one (Q2, Q3). Answer is not offered on a row whose `Agent status` starts `<tool>: PR ready, blocked:` (Q5). The same writes by hand or through the connector are `{"Owner note": "<text>", "Agent blocked": "__NO__"}` and `{"Owner note": "<text>", "Status": "Rework"}`.

**What an old client sees**

- A block that is not redeployed works as before and cannot answer.
- A redeployed block without the column mapped loses only the two actions.
- A playbook copy in another repository that lacks this change does not read notes. Do not use the actions for its tickets until it has the change; the block cannot tell them apart.
- The Symphony adapter's tool may not write `Owner note`, so its workers could read a note but not clear it. Its [profile](../../docs/symphony-notion-adapter.md) changes here; its code is in another repository and needs its own ticket. It has not run against a live Notion yet.

## Playbook steps that change

| File | Step | Change |
| --- | --- | --- |
| `docs/playbooks/tracker.md` | Queue | The query also returns `t."Owner note" AS owner_note` |
| | Claim, Read the claim | Add `Owner note` to `filter_properties` |
| | New section, Owner note | Who writes it, and how a worker takes it (below). Every other file links here |
| | Claim, To release | Read the note once more first. If one arrived during the run, take it and deal with it before the release |
| | Workpad | The feedback line accepts the id `note-<claim generation>` |
| | Blocked | The owner's reply may be in `Owner note`, on the ticket or on the pull request. The note alone is not the answer: the untick or Rework is |
| | Never | Write text in `Owner note` |
| `docs/playbooks/handoff.md` | Start of session, 3 | Rework: feedback may be in the note. Blocked with a note is still not answered |
| | Picking up, 2 | Reconcile also reads the note and the comments since the question |
| | Picking up, 4 | After the claim, take the note. If the last run stopped with a question, there is no reply anywhere, and what it asked for has not visibly been done, block again |
| | Picking up, 6 | Act on the note before the Workpad's next action, which was written before the answer |
| `docs/playbooks/address-review.md` | 1 | The note is one more source of feedback, next to the report, threads and comments. If there is none anywhere, no failing check and no `reason`, block and ask, leaving `Attempts` alone |
| | 2 | "Unless the owner has said what to do" about a risk includes the note |
| | 4 | After the claim, take the note, before anything is fixed |
| | 5, 6 | The note is an item with a disposition. If it contradicts a comment, the note wins, and the Workpad names the comment it went against (Q6) |
| | 7 | The note has no thread, so its disposition is only in the Workpad, like a failing check |
| `docs/playbooks/work-ticket.md` | 1 | After the claim, take the note. It can be there on a first start, if the ticket was blocked while in Ready for Agent. "The owner has not answered" means that `Agent blocked` is still ticked |
| `.claude/skills/dispatch/SKILL.md` | 2, 4 | A row with a note that is not going to a worker in this run is also listed under "needs owner": "unread note; move to Rework to have it read". This changes no other row's action |
| | 4, last line | The owner's answer may come with a note |
| | 6 | The prompt never contains the note. A changed note makes the row different from the one last launched |

Also updated, with no change to a step: `docs/schema.md` (the property), `docs/workflow.md` (Owner gates 3, and Blocked), `docs/architecture.md` (Blocked worker), `docs/symphony-notion-adapter.md` (allowed: clear the note; refused: write text in it) and `control-room/README.md`. `review.md`, `spec.md` and `decompose.md` do not change.

**Taking a note**, once the claim is confirmed:

1. Read `Owner note` in rows mode or by fetching the page. A SQL query can lose links and formatting. If it is empty, there is nothing to take.
2. Copy it into the Workpad word for word, in a code block, with the id `note-<claim generation>`, or `note-<claim generation>-2` for a second one in the same run. Read the Workpad back.
3. Read the claim and the note again. If the note differs from the copy, go back to step 2 with the new text.
4. Clear it (`null`), and read it back.

A crash after step 2 leaves the note in both places. The next worker finds the same text already copied, keeps its id and disposition, and only clears it.

## Data flow

1. A worker blocks the ticket and releases its claim, or hands off a pull request.
2. The owner types a note and presses the button.
3. The block reads the row again. If it changed since the form opened, it stops.
4. The block sends the one update. If the result is uncertain, it reads the row and compares both values.
5. The next dispatch, or a session the owner starts, picks the ticket up as today: an unticked In Progress ticket through `handoff.md`, a Rework ticket through `address-review.md`.
6. The worker claims the ticket, takes the note, acts on it and records the disposition.

## Constraints

| Item | Binding or preference | Why |
| --- | --- | --- |
| Each action is one update with exactly the two properties shown | Binding | Two updates can leave an agent released with no answer |
| The note alone never releases a ticket or starts a worker | Binding | One signal, the one that every playbook and query already uses |
| A released ticket with no reply anywhere, whose request has not visibly been met, is blocked again, and no fix round is spent | Binding | It makes a half-written update harmless |
| A worker clears a note only after its exact text is read back from the Workpad, and only if the note has not changed | Binding | The owner's words are never lost |
| Agents never write text in `Owner note` | Binding | It would look like the owner's answer |
| A note grants no permission and adds no fix round | Binding | Anyone who can edit the row could have written it |
| The dispatcher does not put the note in a worker's prompt | Binding | The worker reads it from the row, as data, after the claim |
| Comments on the pull request and the ticket still count | Binding | The ticket asks for it, and the owner may be in GitHub |
| `Owner note` is not in the block's required columns | Binding | An unmapped column must not take the whole block down |
| The two write shapes are pure functions in `notion.ts` or `model.ts`, like `gateWrite` | Preference | Easy to test without Notion |
| The fresh read before the write uses the SDK's `page.get()` | Preference | The live query may be enough if a test shows that it is |
| The two forms share one component | Preference | They differ only in copy and one property |

New dependencies: none.

## Alternatives

- **Comments from the block.** Rejected: the SDK has no call for them.
- **A Worker with a token that posts a comment.** Rejected: it adds a secret and a service, and the comment and the release would again be two writes.
- **Put the reply in `Agent status`.** Rejected: the agent owns that line and overwrites it.
- **Put the reply in the Workpad.** Rejected: the block cannot write page bodies, and the Workpad belongs to the worker.
- **A new checkbox, "answered".** Rejected: a second signal that can disagree with `Agent blocked`.

## Trade-offs

- There is one more place to look for feedback.
- The owner sees a note on the row only until it is read. After that it is in the Workpad.
- The note is plain text: no images, and no link to a line of code.

## Rollback

Revert the block and redeploy it, then revert the playbooks. Before the second step, list the rows where `Owner note` is not empty and move each text to a comment, because no agent will read it any more. The property can stay, unused. Deleting it is the owner's choice.
