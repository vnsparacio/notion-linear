# Checks: checks and PR status on the ticket row, and the ticket header

> Owner's test: would each check fail on a plausible wrong implementation? What still needs judgment?

Ids are permanent. Never renumber or reuse one. Mark a dropped requirement `withdrawn` and keep its row.

Fixture: sample tickets in every status. Ticket T has spec ids F1 to F6, `PR` number 46 and head `1a2b3c4`. "Header test" is an automated test of the rules, without Notion.

## Requirements

F10, F11, F21 and F26 wait for D9 and are withdrawn if the header has no buttons. The other header ids wait for D7. [What each answer means](spec.md#what-each-answer-means) lists them.

| Id | Input | Expected output | Wrong version it catches | Evidence type | Owner |
| --- | --- | --- | --- | --- | --- |
| F1 | A worker that writes through the Notion connector hands T off for review | `Checks` is set in the same call that clears `Writer`. The row, fetched back, has both | A second write after the release, when the worker no longer holds the ticket | Command output: the call and the row read back | worker |
| F2 | T: F1, F3, F4 and F5 passed on the head, F2 failed, F6 is the owner's (D3). Then: F5 passed only on an earlier commit. Then: no pinned spec, five checks, the last the owner's | `4/6 at 1a2b3c4; failed: F2; owner: F6`. Then `3/6 at 1a2b3c4; failed: F2; not run: F5; owner: F6`. Then `4/5 at 1a2b3c4; owner: A5` | Counts a pass from an old commit, or drops the owner's check from the total | Command output: a real hand-off, its Workpad lines beside its tally | worker |
| F3 | A pull request with CI passed, a review passed and one open thread | The script prints one value with every field of `PR status` in the order in the spec, `reason` last. The line it prints today is unchanged | Changes the line the dispatcher already reads, or leaves out `review` and `threads` | Automated test | CI |
| F4 | A reason with the paths `specs/_template/_x_.md`, `AGENTS.md`, `a*b.js` and one with a backtick | Written to a ticket and read back, the text is what the script printed, with no link | Plain text, where Notion eats `_` and `*`; or a backtick that ends the code formatting early | Automated test for the form; command output for one real write | CI, worker |
| F5 | Two dispatcher runs with the same facts, then one with a new head (D2) | No write on the second run: `Updated` does not move. The third writes `PR status`, in the same call as any change of `Status`, `Agent blocked` or `Agent status` | Compares with `checked` included, so writes each time | Command output: `Updated` after each run | worker |
| F6 | One ticket in each of the 11 statuses | Five steps, exactly one highlighted, and it has the ticket's own status name | Rework or Merging highlights nothing, or shows as In Progress or In Review | Header test | CI |
| F7 | T with every property filled, then changing each source property in turn | Apart from the dimming during a run (F16, F24), each evidence row changes only with the properties the spec names for it | CI read from `next`, or the ticket's `Risk` shown as the class of the files | Header test | CI |
| F8 | One ticket for each row of the verdict table, and one In Review whose `In Review at` mark names another head | The exact sentence. The last one reads "Stuck" or "On hold", not "Finished" | Goes by `policy`, or says "Finished" for every In Review ticket | Header test | CI |
| F9 | `Attempts` 0, 1 and 3; `Writer` filled and empty | Fix rounds 0, 0 and 2 of 2. The holder's text, or "No agent holds this ticket" | Shows `Attempts` as fix rounds | Header test | CI |
| F10 | Each row of the actions table, except Answer and Send to rework | Exactly those buttons. Authorize and the triage moves make the same single update as the control room, through the same code | A second copy of the gate that allows Local with deep, or that sets `Status` separately | Header test; the owner for one real write | CI, owner |
| F11 | Answer on a blocked ticket; Send to rework on an In Review one, and on an In Progress one with `next=fix` | The updates ENG-16 specifies, through the same code as the control room. **Waits for the ENG-16 spec** | Only the status changes and the owner's words are lost | Header test | CI |
| F12 | Second trial (ENG-54), after the deploy without the `containing_page` grants. The owner approves on one ticket if asked, then opens three tickets that were never approved in the first trial: one old, one made after the deploy, one in side peek | The header is on all three with that ticket's own status, not "This ticket cannot be read." After the first approval, Notion does not ask again on the others | An inline block on one page; an approval prompt on every ticket; or no prompt, but a header that cannot read its ticket | Owner's judgment, in Notion. **First trial, 2026-12-29: failed**, Notion asked on every ticket | owner |
| F13 | Read the files listed in the design under Playbooks and skills | Each has its change, and the two forms are defined only in `docs/schema.md`. `docs/symphony-notion-adapter.md` is unchanged | The hand-off step is updated but the dispatcher's list of allowed writes is not; or `Checks` is added to the adapter's allowlist before NL-49 is settled | Command output: `git grep` for the two names | worker |
| F14 | An authorized Codex ticket with an open pull request (D4) | The dispatcher writes its `PR status` and changes nothing else on it | It also moves the ticket's status, or launches a Claude worker | Command output: the row before and after | worker |

## Negative cases

| Id | Input | Expected output | Wrong version it catches | Evidence type | Owner |
| --- | --- | --- | --- | --- | --- |
| F15 | `Checks` is `6/6 at 1a2b3c4`, `PR status` has `head=9f8e7d6` (D1) | "for an older commit, 1a2b3c4", and not styled as passed | A green 6/6 for code nobody checked | Header test | CI |
| F16 | `next=merge-ready`, and `Writer` is filled (D1) | The "An agent is working on this" sentence. No "Ready for your merge decision", no Send to rework | Last round's verdict beside a run that is changing the code | Header test | CI |
| F17 | A new Backlog ticket; one with a `PR` and nothing else; T with `Checks` empty | "No pull request yet." and only the Spec row; "Not read yet..."; "None yet" for Checks | An empty value shown as 0/0, or as failed | Header test | CI |
| F18 | `PR status` is `hello`, lacks `next`, or is for `PR #45` | "The PR status could not be read." with the raw text, no verdict, CI and Review "Unknown" | Facts of another pull request shown as this one's | Header test | CI |
| F19 | A dispatcher run while `Writer` is filled; then one where the script fails | `PR status` does not change in either | Writes over a row that a worker holds, or empties the property | Command output: the row after each | worker |
| F20 | A pull request with 60 paths in its reasons | At most 1,500 characters, only whole reasons, ends `; +<n> more`, and the count is right | Cuts a path in half, or a write that Notion refuses | Automated test | CI |
| F21 | A header write that Notion refuses | The message is shown. The ticket and the button are unchanged | The button shows success | Header test, or the local preview | worker |
| F22 | `Status` not connected; then a page the viewer cannot read | The column's name, or "This ticket cannot be read." No verdict and no buttons | An empty header that reads as nothing to do | Header test | CI |
| F23 | Read the header's writes and its declared access | With D9 (a) it writes nothing and declares no `page.update`. With D9 (b) it writes only `Authorized`, `Runner`, `Route`, `Status` and what ENG-16 adds. It never writes `Checks` or `PR status`, and calls no GitHub API | A merge button | Command output: the diff | worker |
| F24 | A Codex ticket with `Writer` empty, `next=merge-ready` and `Checks` for that head, in Rework, then In Progress, then In Review. The same with `Runner` Local, then empty. Then a Claude ticket in In Progress with `Writer` empty | In Rework and In Progress: "An agent may be working on this. The facts below may be from before its run.", with the evidence dimmed and nothing styled as passed. In Review, and on the Claude ticket: "CI and the review passed. Ready for your merge decision." | Knows a run only from `Writer`, so shows "Ready for your merge decision" while a worker that Symphony started changes the code; or dims every ticket in In Progress | Header test | CI |
| F25 | The grants declared for the header in `control-room/src/index.ts` | `page.read` on `data_source:tickets` and `network.fetch` on `https://github.com`. With D9 (b) also `page.update` on `data_source:tickets`. Nothing on `containing_page` or `workspace` | Drops the update grant but keeps the read grant on `containing_page`, so each ticket still asks | Command output: the declaration | worker |
| F26 | Only with D9 (b). Each button of the header, on a ticket whose open blockers are loaded too | One update, addressed to the page the header is on. No other ticket is written | Uses the access to all of Tickets to write to a blocker, or to a ticket shown before | Header test | CI |

## Needs judgment

- Whether the header is short enough to leave the ticket's own text in view. The owner looks at a screenshot, then at a real ticket.
- Whether the second trial's prompt, if it comes back, is the one this spec expects. The owner notes what the request lists.
- Whether the sentences say what the owner needs. The owner reads them in this pull request.
- Whether the worker's tally is honest. The reviewer compares it with the pull request's line for each id; nothing computes it.
