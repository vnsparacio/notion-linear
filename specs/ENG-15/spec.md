# ENG-15: the control room's Now view, as built

The control room is the Notion custom block in `control-room/`. ENG-11 built its Now view as a spike with no spec. This file describes that view as it is on `main` at `e88c633`, with one decided change (F6, under D1) that is not built yet, so that later tickets can cite requirement ids.

D1 and D2 under Decisions are decided. F6 states the behavior to build; every other row, F30 included, is ready to build from as written.

## Spec

> Owner's test: could two reasonable engineers build different things?

- **User**: the owner of the Tickets database.
- **Problem**: the view has no requirement ids, so a ticket cannot cite it and a reviewer has nothing to check the block against.
- **Current behavior**: the rows under Checks, except F6: the strip on `main` has seven stages, without Watch and Merging. Rules in `model.ts` were read there, and the less obvious ones were run with `node`. Screen behavior was read in `ControlRoom.tsx`, `App.tsx` and `notion.ts`, not observed in a live workspace.
- **Desired outcome**: the view stays as described. The only change to what is built is F6 (D1).
- **Non-goals**: changing the block in this pull request. The Tickets and Waves views and the ticket and project headers, which are not built. Styling and layout. When a ticket reads as Dispatchable, which is ENG-7's subject.
- **Examples**: a Backlog ticket with no tick shows under Authorize; one click opens the gate, a second writes it. A Ready for Agent ticket behind an open blocker shows under Up next as "Starts when ENG-1 is done".
- **Failure states**: a write that fails (F21); tickets that cannot be loaded or read (F38 to F41).
- **Decisions**:

  **D1. Does the status strip show Merging and Watch?** **Decided: (b).** Decided by the session on the owner's delegation, 2026-12-29. The owner may revisit it. Sets F6.
  - (a) Keep the seven stages. No work. Tickets in Merging or Watch are counted nowhere in the strip. A Merging ticket still shows under Running; a Watch ticket shows nowhere in the block unless it is blocked (F2).
  - (b) Add both: Watch after Triage, Merging after In Review. Every status that is not closed is counted. The strip grows to nine cells.
  - (c) Add Merging only. Eight cells; Watch stays invisible.
  - Why: every status that is not closed is counted.

  **D2. Does Up next hide tickets that are not authorized?** **Decided: (a).** Decided by the session on the owner's delegation, 2026-12-29. The owner may revisit it. Sets F30.
  - (a) Keep them, labelled "Not authorized". No work. The Up next count includes tickets that will not start.
  - (b) Hide them. The list and count show only ticked tickets. An unticked Ready for Agent or Rework ticket then appears nowhere in the block, because Authorize lists only Backlog (F4).
  - (c) Hide them and list them under Authorize in Needs you. Nothing is lost, but it changes F4 and needs a decision on what the gate write does to a Rework ticket, which F18 would move to Ready for Agent.
  - Why: Up next is the only place these tickets show.

## Design

> Owner's test: which component owns this? What breaks for old clients? What new dependency is accepted?

- **State owner**: the Tickets database. The block keeps only the selected row, the open gate and the last error.
- **Interfaces**: `model.ts` (pure rules), `notion.ts` (the SDK's value shapes), `ControlRoom.tsx` (the screen), `App.tsx` (loading and binding), and the column keys in `control-room/src/index.ts`.
- **Data flow**: one live query of at most 999 tickets; blockers are joined in the browser; writes go to one row at a time and the live query redraws it.
- **Constraints**:
  - The block writes only the gate (F18) and the triage status (F22), as the viewer (binding).
  - The block never writes a `Runner` and `Route` pair that `docs/schema.md` does not allow (binding).
  - The block's gate rule mirrors the Dispatchable rule in `docs/schema.md` and the queue query in `docs/playbooks/tracker.md`. ENG-7 specifies when a ticket reads as Dispatchable. **A change to one changes the other** (binding).
  - No Notion ID in the repository (binding).
  - Rules stay in `model.ts`, testable without Notion or React (preference).
- **Alternatives**: reading the Dispatchable formula was not possible; a custom block cannot read formula values.
- **Trade-offs**: the rule exists in more than one place, in exchange for a gate the block can show.
- **Rollback**: revert the implementation pull request. The block stores no data of its own.

## Checks

> Owner's test: would each check fail on a plausible wrong implementation? What still needs judgment?

Ids are permanent. Never renumber or reuse one.

"Test" names a test in `control-room/test/model.test.ts`. **None** means no test there covers the row; "partly" says what the test leaves out. "Closed" means Done, Canceled or Duplicate. "Blocked" means `Agent blocked` is ticked. The evidence comes from the implementation worker unless the Owner column says otherwise.

| Id | Input | Expected output | Wrong version it catches | Evidence type | Owner |
| --- | --- | --- | --- | --- | --- |
| F1 | Tickets needing each kind of action | Needs you has four sections in this order: Agent blocked, Merge, Authorize, Triage. An empty section is hidden. The count is the total rows; with none, "Nothing is waiting on you." Closed tickets are never listed | Merge first; a Done blocked ticket listed | Partly: "the queue is sectioned by the owner's action" covers membership, a closed (Done) ticket and the count, not section order or the empty text | worker |
| F2 | A blocked ticket in any status that is not closed and not Rework | It is under Agent blocked and in no other section, with its `Agent status` text, its Runner and Route, and "Open ticket" | A blocked In Review ticket also offered for merge | Partly: "the queue is sectioned by the owner's action" (In Progress only); "a blocked ticket moved to Rework is answered, and queued for a fix round" (Ready for Agent) | worker |
| F3 | In Review, not blocked | Under Merge, with its risk. The button reads "Open PR to merge" and opens `PR` after Notion confirms; with no `PR` it reads "Open ticket" and peeks. Declining the confirmation shows no error. The block does not merge | The block merging, or a dead button with no PR | Partly: "the queue is sectioned by the owner's action" (membership only) | worker |
| F4 | Backlog, not authorized, not blocked | Under Authorize, with priority, risk, and "no blockers" or "after ENG-n" ("unknown" for one it cannot read). Open blockers do not remove it. A Backlog ticket already ticked is in no section | Hiding tickets that have blockers | Partly: "the queue is sectioned by the owner's action" (membership only, not the chips) | worker |
| F5 | Triage, not blocked | Under Triage, with its `Source`. A Watch ticket is not listed | Listing Watch tickets | Partly: "the queue is sectioned by the owner's action" (Triage only, no Watch case) | worker |
| F6 | Any loaded tickets (D1) | The strip has nine cells and counts Triage, Watch, Backlog, Ready for Agent, In Progress, Rework, In Review, Merging, Done, in that order, including zeros. Every status that is not closed is counted. Canceled and Duplicate are not counted | Merging added to the In Review count; Watch left out | **None** | worker |
| F7 | Two or more rows in Agent blocked, Merge or Triage, or in Running | Longest without an edit first; a ticket with no edit time before all | Newest first | **None** | worker |
| F8 | Rows in Authorize or Up next | Urgent, High, Medium, Low, then no priority; within one, lowest ticket number first, and a ticket with no number last | A missing number sorting as 0 | Partly: "the queue is sectioned by the owner's action" and "a ticket with no Ticket ID sorts after numbered ones of the same priority" (Authorize only; not all priorities, not numbers within one) | worker |
| F9 | A blocker that is Done, Canceled, Duplicate, in another status, or not loaded | It is open unless closed. One that is not loaded is open | Treating In Review or an unloaded blocker as finished | Partly: "a blocker counts until it is Done, Canceled or Duplicate" (no Canceled or Duplicate case) | worker |
| F10 | A tick, a pair and a status, with and without open blockers (the screen shows this rule through F31 to F35; `dispatchable()` states it and nothing on screen calls it) | The gate passes only if ticked, the pair is allowed, and either no blocker is open or the status is not Ready for Agent. A blocker list too long to read counts as open | Blockers stopping a running ticket | Partly: "blockers gate a waiting ticket, not one already in progress" and "not dispatchable without the tick or with a bad pair" (no long-list case) | worker |
| F11 | Each `Runner` and `Route` value, including empty | Allowed pairs: Claude or Codex with standard or deep; Local with pi or swift. Nothing else | Local offered deep | Test: "only the pairs in docs/schema.md are allowed" | worker |
| F12 | A relative age | "now" under 1 minute, then "Nm" under 1 hour, "Nh" under 1 day, then "Nd", rounded down; nothing with no edit time. Needs you rows and Running cards show it | "0m" or rounding up | **None** | worker |
| F13 | A Needs you row | `Space` peeks at it from any section, and so does clicking the title. The title of a ticket with none is "Untitled" | Title click writing or navigating away | **None** | owner, in Notion |
| F14 | `J`, `K` or the arrows | The selection moves one row across sections and stops at each end; the first row is selected at the start. Moving closes the gate | Wrapping round, or a gate left open | **None** | owner, in Notion |
| F15 | `Enter` on a row | Agent blocked or Triage: peek. Merge: as F3's button. Authorize: opens the gate, and writes it if already open for that row | `Enter` writing from a closed gate | **None** | owner, in Notion |
| F16 | A key with Cmd, Ctrl or Alt, or typed while a button or field has focus | Ignored, except `Esc` from a button or field, which closes the gate | `1` moving a ticket while a button has focus | **None** | owner, in Notion |
| F17 | "Authorize" or `A` on an Authorize row | The gate opens and writes nothing. It preselects the ticket's Runner, else Claude, and its Route if that pairs, else the first allowed. Changing Runner keeps the Route if it pairs, else the first. Cancel and `Esc` close it. The confirm button reads "Authorize for Runner · route" | One click authorizing; a pair left that is not allowed | **None** | worker |
| F18 | Confirming the gate | One update sets `Authorized`, `Runner`, `Route` and Status Ready for Agent. A pair that is not allowed is refused and nothing is written | Four separate writes; Status not set | Partly: "the gate write sets all four properties, or throws" (not that it is one update) | worker; owner for a real write |
| F19 | The open gate, with and without open blockers | It says "One write: Authorized, Runner, Route and Ready for Agent." then "It starts when ENG-n is done." ("are" for several, "its blocker" for one it cannot read) or "The next dispatch poll picks it up." | Promising a start while blocked | **None** | worker |
| F20 | A write in progress | No second write starts; triage and confirm buttons are disabled | A double click writing twice | **None** | worker |
| F21 | A write that fails | An alert reads "ENG-n: message" (the title if there is no number). The row stays, and an open gate stays open | Closing the gate as though it had worked | **None** | worker |
| F22 | A Triage row: a button, or `1` to `4` | Only Status changes: Backlog, Watch, Duplicate or Canceled, in that order. The last button reads "Cancel" | Ticking `Authorized` on the way to Backlog | **None** | worker |
| F23 | A blocked ticket moved to Rework | It counts as answered: not under Agent blocked, and listed in Up next. Unticking `Agent blocked` answers it in any status | The owner asked again about an answered ticket | Test: "a blocked ticket moved to Rework is answered, and queued for a fix round" (the untick is not covered) | worker |
| F24 | In Progress or Merging, blocked or not | Running lists those not blocked. `Writer` is not read. The count is shown; with none, "No ticket is in progress." | A blocked ticket shown as running | Partly: "the queue is sectioned by the owner's action" (In Progress and blocked; no Merging case) | worker |
| F25 | A Running card | Number, title (click peeks), `Agent status`, Runner and Route, "attempt N" when `Attempts` has a value, including 0, and "active" or "silent" with the age | `Attempts` 0 hidden | **None** | worker |
| F26 | A Running ticket not edited for 45 minutes or more | Flagged "silent", otherwise "active". The time is the page's last edit, by anyone | Flagging at 44 minutes, or not at 45 | Partly: "a quiet worker is flagged, a PR waiting on CI is not" (60 and 10 minutes, not the boundary) | worker |
| F27 | A quiet ticket whose `Agent status` contains "PR ready", any case | Not flagged | A wait on CI flagged as a dead worker | Test: "a quiet worker is flagged, a PR waiting on CI is not" (lower-case "PR ready" text only) | worker |
| F28 | Ready for Agent and Rework tickets | Up next lists them, except an unanswered blocked one. Blockers and a bad pair do not remove a ticket. The count is shown; with none, "Nothing is waiting for a worker." | Hiding a ticket the gate refuses, with no reason given | Partly: "a blocked ticket moved to Rework is answered, and queued for a fix round" (blocked cases only) | worker |
| F29 | Up next with both statuses | All Rework first, then F8's order | An Urgent new ticket ahead of a Low fix round | Test: "rework goes ahead of new work in the dispatch order" | worker |
| F30 | A Ready for Agent or Rework ticket that is not authorized (D2) | It is listed, with "Not authorized" | Silently dropping it | Partly: "rework goes ahead of new work in the dispatch order" lists unticked tickets; no test asserts the label | worker |
| F31 | An Up next card | Number, title (click peeks), Runner and Route, and one reason from F32 to F35, the first that applies in that order (F30 before all) | Two reasons, or "Waiting" for a ticket the gate refuses | **None** | worker |
| F32 | Ticked, pair not allowed | "X and Y are not an allowed pair", with "No runner" or "no route" for an empty one | A bad pair shown as waiting | **None** | worker |
| F33 | Ready for Agent, blocker list too long to read | "Has more blockers than the block can read" | "Waiting for a worker" | **None** | worker |
| F34 | Ready for Agent with open blockers | "Starts when ENG-1 is done", or "Starts when ENG-1, ENG-2 are done"; one it cannot read is "a ticket this block cannot read" | Naming closed blockers | Partly: "blockers gate a waiting ticket, not one already in progress" (one loaded blocker) | worker |
| F35 | No reason above applies | "Fix round, waiting for a worker" for Rework, even with open blockers; else "Waiting for a worker" | A fix round held on a blocker | Partly: "a blocked ticket moved to Rework is answered, and queued for a fix round" (no blocker case; not the other text) | worker |

Negative cases:

| Id | Input | Expected output | Wrong version it catches | Evidence type | Owner |
| --- | --- | --- | --- | --- | --- |
| F36 | Data source loading, unreadable by the viewer, not connected, or in error | "Loading tickets…", a message about access, a prompt to choose the Tickets database, or the error. No queue | An empty queue that reads as nothing to do | **None** | worker |
| F37 | Title, Status, Authorized, Runner or Route not mapped | The block names the unmapped columns and shows no queue. Other columns are optional and read as empty when unmapped or restricted | A gate offered with no `Authorized` column | **None** | worker |
| F38 | The ticket query still loading, or failed | "Loading tickets…", or the error | A partial or empty queue | **None** | worker |
| F39 | More tickets than the query returns | "Showing the first N tickets. Counts and blockers cover loaded tickets only." | Counts that look complete | **None** | worker |
| F40 | A row whose title or status the viewer cannot read | Left out, with "N tickets are left out because you cannot read its title or status." ("1 ticket is") | A row with a blank status | **None** | worker |
| F41 | A blocker on a row that was left out or not loaded | Counted as open, as F9 | Authorize promising an immediate start | Partly: "a blocker counts until it is Done, Canceled or Duplicate" (a missing id) | worker |
| F42 | The implementation pull request (the Notion ID constraint under Design) | The `leaks` job in CI passes | A data source ID hard-coded in the block | CI: the `leaks` job in `.github/workflows/ci.yml` | worker |

- **Needs judgment**:
  - Whether the screen behavior in F13 to F16 works in a real workspace, where Notion decides which keys reach the block.
  - That the block writes as the viewer (Design): no test can see whose access a write uses. A reviewer reads that every write goes through the custom block SDK, with no token or server of the block's own.
  - That a change to the gate rule also changes `docs/schema.md` and the queue query in `docs/playbooks/tracker.md` (Design): no test or CI job compares them. A reviewer of any pull request that changes one reads the other two.

  The layout and the section hints are not specified.

Behavior that is built and that approval accepts. Each could be a later ticket:

- With a blocker list too long to read and every loaded blocker closed, the Authorize chip says "no blockers" and the gate says the next poll picks it up, while Up next would say it has more blockers than the block can read.
- If `Blocked by` is not mapped, every ticket shows as having no blockers. If `Agent blocked` is not mapped, no ticket shows as blocked.
- A Backlog ticket that is already ticked appears in no list.
- Running shows a ticket whose worker released it at a mid-ticket stop, because `Writer` is not read.
- Any edit to a ticket, including the owner's, resets its silent timer.

## Plan

> Owner's test: can it be reversed? Which choices may the worker make?

- **Work order**: one implementation ticket.
  1. Build F6 as decided under D1: add Watch and Merging to the stages in `model.ts`.
  2. F30 is built (D2): change nothing but its tests.
  3. Add tests for the rows marked none or partly whose rule is in `model.ts`: F4 to F10, F12, F18, F23, F24, F26 to F35.
  4. Keep the screen rows as they are, and check them by reading or in Notion: F1 to F3, F11, F13 to F17, F19 to F22, F25, F36 to F41. CI checks F42.
- **Write boundaries**: `control-room/`. A change to the gate rule also touches `docs/schema.md` and `docs/playbooks/tracker.md`, with ENG-7.
- **Dependencies**: none. No new package.
- **Preferred method**: change the lists in `model.ts` and cover them there. The worker may choose test names and whether to add screen tests.
- **Risk**: low. The block is a spike, and the one change is to what is shown.
- **Validation commands**: in `control-room/`, `npm ci`, `npm test`, `npm run check`; at the root, `node scripts/check-links.mjs`.
- **Release plan**: the owner merges, then deploys the block with the steps in `control-room/README.md`.
