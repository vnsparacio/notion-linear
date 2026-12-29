# Plan: answer a blocked agent, and send work back, from the control room

> Owner's test: can each step be reversed? Which tickets may run together? Which choices may the worker make?

## Work order

Agents learn to read the note before the owner can send one from the block. The other order would leave notes unread.

| Step | Ticket to create | Requirements | Can run alongside | How to reverse it |
| --- | --- | --- | --- | --- |
| 1 | Read and clear the owner's note in the playbooks and dispatch | F7, F8, F9, F10, F11, F12, F18, F19, F20, F21 | Work outside its files | Revert the PR, after moving unread notes to comments |
| 2 | Answer and Send to rework in the control room | F1, F2, F3, F4, F5, F6, F13, F14, F15, F16, F17 | None, it needs step 1 | Revert the PR and redeploy the block |

No question blocks a ticket: Q1 to Q6 are decided in [spec.md](spec.md#decisions). If the owner revisits one after the merge, these ids change: Q1, F7 and F20; Q2, F6; Q3, F17; Q4, F12; Q5, F5; Q6, F10.

## Write boundaries

- **Step 1:** the files that [design.md](design.md#playbook-steps-that-change) lists, except `control-room/README.md`. In the live database, only the new `Owner note` property, on the owner's word (Q4).
- **Step 2:** `control-room/` only.
- **Off limits in both:** `Authorized`, `Runner`, `Route`, the `Dispatchable` formula, the fix-round limit, `scripts/`, CI, and real tickets as test data.

## Dependencies

- Step 1's trial runs need the `Owner note` property in the live database. A session adds it through the connector, on the owner's word in that session (Q4). A worker that finds it missing and does not have that word blocks the ticket and asks.
- Step 2 waits for step 1.
- **ENG-15** writes the spec of the Now view as built, and **ENG-17** the spec of the ticket row and header. Both describe the rows that step 2 changes. If either is merged before this spec, compare them first. Implementation tickets that change `control-room/blocks/` are linked with `Blocked by`, never run together.
- **ENG-8** is about Notion turning file names into links. The code block in "Taking a note" is enough here, and does not wait for it.

## Preferred method

- **Step 1:** write the Owner note section in `tracker.md` first, then link to it from the other files. Do not repeat the procedure.
- **Step 2:** write the failing tests first, with the fake row store from [checks.md](checks.md).

The worker may choose component and function names, styling, how the store is faked, the order of the trial runs, and whether one trial ticket serves several checks. The worker may not change anything marked binding in [design.md](design.md).

## Risk

- **Notion saves only half of an update.** Unlikely. It would show as a worker that asks for a missing reply, or a blocked row that already has a note. The owner is asked to accept this, because the documentation makes no promise and no check here can force it.
- **Someone else with edit access writes the note.** The same is true of comments today. The note grants no permission, so the worst case is unwanted work inside the approved scope, seen in the pull request. The owner is asked to accept this.
- **An agent skips the note.** The playbooks are conventions. It would show as a note that is still there after a run, which the dispatcher then lists.
- **The owner clicks before step 1 has reached a repository that copies these playbooks.** The note stays unread. The owner updates that repository first.

## Validation commands

- `cd control-room && npm ci && npm test && npm run check`: every test passes and the types check (step 2). The `control-room` check in CI runs the same commands, and its result is the evidence.
- `node scripts/check-links.mjs`: 0 broken links (both).
- `git ls-files -- 'scripts/*.test.mjs' | xargs node --test`: every test passes (both).
- The Notion ID search in `AGENTS.md`, Definition of done: no match (both).
- The trial runs in [checks.md](checks.md), with their calls in the pull request (step 1).

## Release plan

1. A session adds the property to the live database through the connector, on the owner's word in that session (Q4).
2. Step 1 merges. The owner may already type a note in Notion by hand.
3. Step 2 merges. The owner redeploys the block and maps `Owner note` under Data access.
4. The owner answers one throwaway ticket and sends one to rework, and the worker's record is compared with what was typed.
5. Afterwards, look for notes that are still there a day later. Each one is an agent that did not read.
