# ENG-16: answer a blocked agent, and send work back, from the control room

> Owner's test: could two reasonable engineers read this and build different things? Decide the disputed case now, under Decisions.

## User

The owner, looking at the control room, with an agent that stopped to ask something or a finished pull request that needs changes.

## Problem

The control room shows that an agent is waiting, but the owner cannot answer there. The answer has to be a comment somewhere else, followed by a separate change to the ticket.

## Current behavior

Read in the code and playbooks at `e88c6339bdd070492eaee442e5f1bc5d5d32c8ba`, and in the documentation of the installed block SDK, version 0.10.3. The block was not run.

- **In the block:** an "Agent blocked" row shows the question (`Agent status`) and one button, "Open ticket". A "Merge" row has one button, "Open PR to merge", or "Open ticket" when it has no pull request. Neither writes anything.
- **By hand:** the owner unticks `Agent blocked`, or moves a ticket that has a pull request to Rework, and writes the reply in a comment ([tracker.md, Blocked](../../docs/playbooks/tracker.md#blocked)). These are separate steps, so a worker can start before the reply exists.
- **The block cannot help with comments.** The SDK has no call to read or write one. It can write several properties of a row in one update.
- **For agents:** only `address-review.md` says to look for the owner's comments. `handoff.md`, which a worker follows after an answer, does not say where the answer is.

## Desired outcome

The owner types a reply in the row and presses one button. The reply and the change that releases the agent are saved together, in a new text property, `Owner note`. The next worker reads it, acts on it and records what it did.

- **Answer** saves the note and unticks `Agent blocked`.
- **Send to rework** saves the note and sets `Status` to Rework. The note may be empty (Q2); an answer may not (Q3).

Comments on the pull request and on the ticket still count. The note is one more place to look, not a replacement. If the two contradict each other, the note wins, and the worker says so in the Workpad (Q6).

## Non-goals

- Reading or writing comments from the block.
- The ticket header, and any status or check shown on the row.
- A conversation. A note is one message to the next worker.
- Permission. A note never authorizes a ticket, approves a spec or asks for a merge.
- More fix rounds. The limit of two stays, whatever the note says.

## Examples

**Answer.** ENG-31 is In Progress and blocked: "claude: blocked: keep the old column or drop it?" The owner presses **Answer**, types "Keep it. Drop it in a later ticket." and presses **Send answer**. The row leaves "Needs you". Under Running it reads "Answered, waiting for a worker". The next worker copies the note into the Workpad, clears the property and keeps the column.

**Rework.** ENG-32 is In Review with a pull request. The owner presses **Send to rework**, types "The empty state needs a link to the docs." and confirms. The ticket moves to Up next. The worker treats the note as one item of the fix round, next to any open review thread.

**A note typed straight into Notion** works the same way, if the owner also unticks `Agent blocked` or sets Rework. The note alone releases nobody.

Exact copy:

| Where | Text |
| --- | --- |
| Buttons on a blocked row | **Answer**, except on a row the dispatcher blocked over its pull request (Q5); **Send to rework**, if the ticket has a pull request; and "Open ticket" as today |
| Button added to a Merge row | **Send to rework** |
| Answer form | Label "Your answer". Under it: "Saves your note and unticks Agent blocked. The next dispatch picks it up." Buttons **Cancel** and **Send answer**, which is disabled while the text is empty or only spaces (Q3) |
| Rework form | Label "What should change". Under it: "Saves your note and moves the ticket to Rework." Buttons **Cancel** and **Send to rework**, which reads **Send to rework without a note** while the text is empty (Q2) |
| Rework form, `Attempts` at 3 or more | Adds: "Both fix rounds are used, so no worker will start." The button still works |

`Enter` on a blocked row opens the Answer form, or the ticket if Answer is not offered. `R` opens the Rework form where it is offered. Inside the text box, keys only type, except `Esc`, which closes the form.

## Failure states

- **The save is refused.** "Not saved. <Notion's message>". The ticket is unchanged and the typed text stays.
- **The save cannot be confirmed**, such as a timeout. The block reads the ticket again. If both values arrived, it is treated as saved. If not, it says "Could not confirm the save. Check the ticket before you try again." and keeps the text. It never repeats the write by itself.
- **The ticket changed while the form was open**: it is no longer blocked, asks something else, or has left the status it had. Nothing is written: "This ticket changed since you opened it. Read it again before you send." The text stays.
- **An unread note is already there.** The form opens with that text in it, so it is edited and never silently replaced.
- **`Owner note` is not connected** in the block's settings. Neither action is offered; the row says "Map Owner note in Data access to answer here." The rest of the block works.
- **Only half arrived.** Released with no note: the worker looks for a comment, and for whether what it asked for has been done, such as access that now works. If neither is there, it blocks the ticket again and asks, without using a fix round. A note with the ticket still blocked: no worker starts, and the row still shows under "Agent blocked".

## Decisions

All six are decided. The owner delegated these decisions to the session and did not answer them one by one, so each may be revisited. "Recommended" marks what the planner advised; Q4 was decided against that advice. The rest of this spec states the decided behavior.

| Disputed case | Options | Decision | Decided by |
| --- | --- | --- | --- |
| **Q1.** What happens to a note once it is read? | **A (recommended):** the worker copies it to the Workpad, then clears it. The property is always "unread", and the Workpad is the history. **B:** it stays until the owner overwrites it. Visible longer, but nobody can tell read from unread. **C:** each note is added below the last with a date. Full history on the row, but it grows and every worker must find the new part | **A.** The worker copies the note to the Workpad, then clears it | Decided by the session on the owner's delegation, 2026-12-29. The owner may revisit it. |
| **Q2.** May the owner send to rework with no note? | **A (recommended):** yes, because the reasons may be comments on the pull request, which the block cannot see. The button then reads "Send to rework without a note". **B:** no. Always a reason on the ticket, but an owner who already commented has to repeat it | **A.** Yes. The button then reads "Send to rework without a note" | Decided by the session on the owner's delegation, 2026-12-29. The owner may revisit it. |
| **Q3.** May the owner answer with no note? | **A (recommended):** no. The agent asked something, and "Done" is enough if the answer was an action. **B:** yes, as unticking by hand allows today. Faster, but the worker may block again because it finds no reply | **A.** No. An answer needs a note | Decided by the session on the owner's delegation, 2026-12-29. The owner may revisit it. |
| **Q4.** Who adds `Owner note` to the live database? | **A (recommended):** the owner, by hand, before the step 1 pull request merges. **B:** a session adds it through the connector, on the owner's word. No manual step there, but an agent changes the shape of the live database. The owner connects the column in the block's settings in both cases | **B.** A session adds it through the connector, on the owner's word in that session. Reason: the owner asked the session to handle the work and not to leave manual steps where an agent can do one, and agents have changed this schema before on the owner's word. The owner still connects the column in the block's settings | Decided by the session on the owner's delegation, 2026-12-29. The owner may revisit it. |
| **Q5.** A blocked row whose `Agent status` starts `<tool>: PR ready, blocked:` was blocked by the dispatcher over its pull request. Unticking it starts no worker, and the dispatcher ticks it again while the cause is there. Is Answer offered? | **A (recommended):** no, only Send to rework and Open ticket, so that no reply is left unread. **B:** yes, and the dispatcher starts a worker for it. Uniform buttons, but it starts fix work outside Rework, which is what authorizes a fix round today | **A.** No Answer button on such a row, only Send to rework and Open ticket | Decided by the session on the owner's delegation, 2026-12-29. The owner may revisit it. |
| **Q6.** The note and a comment contradict each other | **A (recommended):** the note wins, because it was saved with the release, and the worker says so in the Workpad. **B:** the worker blocks and asks. Safer, but costs a round trip | **A.** The note wins, and the worker says so in the Workpad | Decided by the session on the owner's delegation, 2026-12-29. The owner may revisit it. |

Decided by the planner, and open to change like anything else here: the wording above, the keys, that Send to rework is offered only when the ticket has a pull request (the existing rule), and that it still works when both fix rounds are used, with a warning.
