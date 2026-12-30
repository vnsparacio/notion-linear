# ENG-15: the control room's Now view, as built

The control room is the Notion custom block in `control-room/`. ENG-11 built its Now view as a spike with no spec. This file describes that view as it is on `main` at `e88c633`, with one decided change (F6, under D1) that is not built yet, so that later tickets can cite requirement ids.

D1 to D12 under Decisions are decided. F6 states the behavior to build, and so do the rows that the ENG-24 amendment changed or added.

**The ENG-24 amendment** adds three things to the view: the gate opens on a recommended route, a failed load can be retried, and tickets can be authorized in bulk. It changes F15, F17, F36 and F38 and adds F43 to F50. None of it is built. Its decisions, D3 to D12, were answered by the owner, and a row marked with one of them states the option chosen. One of them, D7, departs on the Now view from F9 of the approved `specs/ENG-18/`.

**The ENG-58 amendment** lets the project picker of [ENG-18](../ENG-18/spec.md#the-eng-58-amendment-choosing-a-project) narrow this view, and adds F51 to F53. Its decisions are D9 to D17 in `specs/ENG-18/`, decided there; they are not the D9 to D12 of this file. The chosen project is kept in this browser (`specs/ENG-18/` D12), so a reload does not reset it. With a project chosen, the rows above change as follows:

- **Several projects can be chosen** since [the ENG-95 amendment](../ENG-18/spec.md#the-eng-95-amendment-several-projects-at-once). "Alpha" in F51 to F53 means Alpha alone. With several, the line of F52 ends "outside these projects." (`specs/ENG-18/` F57).
- **Narrowed to that project's tickets:** F1, F2, F3, F4, F5, F6, F14, F23, F24, F28, F30 and F44.
- **Not narrowed, but reached when the picker unticks a hidden ticket (F53):** F47, F49 and F50.
- **No change:** every other row, read for the tickets shown. Blockers are still read from every loaded ticket (F9, F10, F19, F34, F41).

## Spec

> Owner's test: could two reasonable engineers build different things?

- **User**: the owner of the Tickets database.
- **Problem**: the view has no requirement ids, so a ticket cannot cite it and a reviewer has nothing to check the block against.
- **Current behavior**: the rows under Checks, except F6: the strip on `main` has seven stages, without Watch and Merging. Rules in `model.ts` were read there, and the less obvious ones were run with `node`. Screen behavior was read in `ControlRoom.tsx`, `App.tsx` and `notion.ts`, not observed in a live workspace.
- **Current behavior for the ENG-24 amendment**, read on `main` at `cdc0b4c`, not observed in a live workspace:
  - The gate preselects from the ticket's own `Runner` and `Route`. A recommended route exists only as a sentence in the ticket body, which the block does not read.
  - When the query fails, `App.tsx` shows the error message and nothing else. It has no way to ask again. The SDK (`@notionhq/custom-blocks` 0.10.3, read in its code) keeps the last loaded rows with a failed snapshot, has no refetch call, and sends a new request when a query is released and subscribed again. Whether Notion later sends a good result on its own is unknown.
  - On 2026-12-29 the owner saw "Getting the database results took too long. Try again later." on the live page. The cause was not found.
  - The Authorize section has no checkboxes, and each ticket is authorized on its own.
- **Desired outcome**: the view stays as described, with these changes to what is built: F6 (D1), the recommended route (F17, F43), trying again (F36, F38) and bulk authorize (F15, F44 to F50).
- **Non-goals**: changing the block in this pull request. Finding the cause of the timeout, and retrying without being asked. Bulk authorize on the Tickets tab, which stays as `specs/ENG-18/` has it. The Tickets and Waves views and the ticket and project headers, which are not built. Styling and layout. When a ticket reads as Dispatchable, which is ENG-7's subject.
- **Examples**: a Backlog ticket with no tick shows under Authorize; one click opens the gate, a second writes it. A Ready for Agent ticket behind an open blocker shows under Up next as "Starts when ENG-1 is done". A ticket with no `Route` and `Recommended route` deep opens its gate on Claude · deep. The owner ticks three Authorize rows, presses "Authorize 3", picks a pair and confirms in one panel.
- **Failure states**: a write that fails (F21); tickets that cannot be loaded or read (F36, F38 to F41); a bulk write that fails part way (`specs/ENG-18/` F11, through F44).
- **Decisions**:

  **D1. Does the status strip show Merging and Watch?** **Decided: (b).** Answered by the owner in the session, 2026-12-29. Sets F6.
  - (a) Keep the seven stages. No work. Tickets in Merging or Watch are counted nowhere in the strip. A Merging ticket still shows under Running; a Watch ticket shows nowhere in the block unless it is blocked (F2).
  - (b) Add both: Watch after Triage, Merging after In Review. Every status that is not closed is counted. The strip grows to nine cells.
  - (c) Add Merging only. Eight cells; Watch stays invisible.

  **D2. Does Up next hide tickets that are not authorized?** **Decided: (a).** Answered by the owner in the session, 2026-12-29. Sets F30.
  - (a) Keep them, labelled "Not authorized". No work. The Up next count includes tickets that will not start.
  - (b) Hide them. The list and count show only ticked tickets. An unticked Ready for Agent or Rework ticket then appears nowhere in the block, because Authorize lists only Backlog (F4).
  - (c) Hide them and list them under Authorize in Needs you. Nothing is lost, but it changes F4 and needs a decision on what the gate write does to a Rework ticket, which F18 would move to Ready for Agent.

  **D3 to D12 are decided.**

  | Disputed case | Options and what each costs | Recommendation | Decision | Blocks |
  | --- | --- | --- | --- | --- |
  | **D3.** The ticket already has a `Route` and a different `Recommended route`. Which does the gate preselect? | (a) The ticket's `Route`. Someone set it on this ticket; a stale one is preselected, visibly if D5 is (b). (b) The recommendation. Fixes a stale `Route`, and overrides a choice the owner may have made by hand | (a) | (a), the owner, in the session, 2026-12-29 | F17 |
  | **D4.** The recommendation does not pair with the selected `Runner`, such as pi under Claude | (a) The first allowed route. The recommendation is not used until a Runner that pairs is chosen. (b) For a ticket with no `Runner`, also preselect a Runner that pairs, here Local. Fewer clicks, and the recommendation then chooses the runner too | (a) | (a), the owner, in the session, 2026-12-29 | F17 |
  | **D5.** Does the gate show that a route was recommended? | (a) No. Nothing new to read, and a preselected choice cannot be told from the default. (b) The recommended route's button reads "deep (recommended)", whether or not it is selected. Longer button | (b) | (b), the owner, in the session, 2026-12-29 | F17 |
  | **D6.** Is a recommended runner wanted as well? | (a) No. One property; the runner stays the ticket's, else Claude. (b) A second property, `Recommended runner`. A Local or Codex recommendation can be carried, with one more value for whoever files a ticket to guess | (a) | (a), the owner, in the session, 2026-12-29 | F43 |
  | **D7.** Does the bulk panel preselect? `specs/ENG-18/` F9 says nothing is preselected | (a) Never, as F9. One more click, and the two bulk panels stay the same. (b) Only when every ticked ticket has the same recommendation, none has a different `Route`, and it pairs with the Runner they share, or with Claude when none has a Runner. Faster, and the Now panel departs from F9 | (b): the ticket proposed preselecting on a shared recommendation | (b), the owner, in the session, 2026-12-29. **This departs from F9 of the approved `specs/ENG-18/`** ("Nothing is preselected"), on the Now view only. The Tickets tab keeps F9 | F48 |
  | **D8.** Who adds `Recommended route` to the live database? | (a) The owner, in Notion. (b) An agent through the connector, once the owner says so in a session, as in `specs/ENG-17/` D5. No work for the owner; an agent changes the schema | (b) | (b), the owner, in the session, 2026-12-29 | F43 |
  | **D9.** Who fills it in on the Backlog tickets that are already open? | (a) The owner, by hand. (b) An agent copies the sentence in each body, once the owner says so in a session, and lists what it wrote. A body with no clear sentence is left empty. (c) Nobody. Only new tickets have it | (b) | (b), the owner, in the session, 2026-12-29 | F43 |
  | **D10.** A load fails while rows are on screen | (a) Keep the rows under the error, with every write disabled until a load succeeds. The queue can still be read; it may be out of date. (b) Keep the rows and allow writes. Nothing waits, and a gate can be opened on a ticket that has since changed. (c) The error and "Try again" only, as today. Simplest, and the queue is gone until a load succeeds | (a) | (a), the owner, in the session, 2026-12-29 | F38 |
  | **D11.** What do the single gate and a selection do to each other? | (a) Once two or more are ticked, an open gate closes and the rows' "Authorize" buttons are hidden, so there is one way to write at a time. With one ticked, the gate works as today. (b) The row buttons and gate keep working beside the bar. One ticket can be done alone without unticking, and two panels can be open | (a) | (a), the owner, in the session, 2026-12-29 | F49 |
  | **D12.** What do `A` and `Enter` do on an Authorize row while two or more are ticked? | (a) Both open the bulk panel and never write. The keys stay useful. (b) Both do nothing. No surprise, and the keyboard needs Tab to reach the bar. (c) Both act on the selected row alone, as today. Contradicts D11 (a) | (a) | (a), the owner, in the session, 2026-12-29 | F15, F49 |

## Design

> Owner's test: which component owns this? What breaks for old clients? What new dependency is accepted?

- **State owner**: the Tickets database. The block keeps only the selected row, the open gate, the ticked rows, the open bulk panel, the last loaded rows (D10) and the last error. A reload resets them.
- **Interfaces**: `model.ts` (pure rules), `notion.ts` (the SDK's value shapes), `ControlRoom.tsx` (the screen), `App.tsx` (loading and binding), and the column keys in `control-room/src/index.ts`.
- **New property**: `Recommended route` on Tickets, a select with the options of `Route` (standard, deep, pi, swift). Whoever creates a ticket sets it at creation, beside the sentence in the body that gives the reason. Agents do not change it afterwards, and it never counts towards the gate or the `Dispatchable` rule. The owner may change it at any time. It is bound in `index.ts` under the key `recommendedRoute`, optional. **After deploying, the owner maps it in Data access.**
- **Documents that change with it**: `docs/schema.md` (the property, under Identity and planning, with its writer), `docs/playbooks/decompose.md` (Ticket rules and Create) and `docs/playbooks/tracker.md` (Follow-up ticket).
- **Data flow**: one live query of at most 999 tickets; blockers are joined in the browser; writes go to one row at a time and the live query redraws it. Trying again releases the query or data source subscription and subscribes again. A new subscription starts with no rows, so keeping them on screen (D10) means the block holds the last loaded result itself.
- **Bulk authorize**: F8 to F11 of `specs/ENG-18/` [checks](../ENG-18/checks.md), as they stand at the commit an implementation ticket pins for this file. One departure, on the Now view only: F9 says nothing is preselected, and F48 preselects a pair in one case (D7). On the Now view, "the Tickets tab" reads as the Authorize section, "Authorize selected" is the bar's "Authorize N" button, and no filter but the project picker (F53) can hide a ticked ticket.
- **Constraints**:
  - The block writes only the gate (F18) and the triage status (F22), as the viewer (binding).
  - The block never writes a `Runner` and `Route` pair that `docs/schema.md` does not allow (binding).
  - The block's gate rule mirrors the Dispatchable rule in `docs/schema.md` and the queue query in `docs/playbooks/tracker.md`. ENG-7 specifies when a ticket reads as Dispatchable. **A change to one changes the other** (binding).
  - No Notion ID in the repository (binding).
  - Bulk authorize writes only tickets the owner ticked, through `gateWrite` (binding).
  - `Recommended route` never changes what is written until the owner confirms a gate, and agents still never set `Route` (binding).
  - The bulk panel, the bar and every message are inside the block's frame; a custom block cannot draw outside it (binding).
  - The bar sits at the top of the Authorize section, and the bulk panel opens under it (preference).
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
| F15 | `Enter` on a row, with fewer than two rows ticked, or on a row outside Authorize | Agent blocked or Triage: peek. Merge: as F3's button. Authorize: opens the gate, and writes it if already open for that row. With two or more ticked, an Authorize row follows F49 | `Enter` writing from a closed gate | **None** | owner, in Notion |
| F16 | A key with Cmd, Ctrl or Alt, or typed while a button or field has focus | Ignored, except `Esc` from a button or field, which closes the gate | `1` moving a ticket while a button has focus | **None** | owner, in Notion |
| F17 | "Authorize" or `A` on an Authorize row (D3, D4, D5) | The gate opens and writes nothing. Runner: the ticket's, else Claude. Route, the first of these that pairs with that Runner: the ticket's `Route`, its `Recommended route`, the first allowed. Changing Runner keeps the selected route if it pairs, else takes the recommendation if it pairs, else the first. The recommended route's button reads "<route> (recommended)". With no recommendation the gate is as before. Cancel and `Esc` close it. The confirm button reads "Authorize for Runner · route" | A recommendation silently overriding the `Route` a ticket already has: `Route` standard with a recommendation of deep must open on standard, with deep marked. Also: one click authorizing; a pair left that is not allowed | automated test for the order, screenshot for the mark | worker |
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
| F36 | Data source loading, unreadable by the viewer, not connected, or in error | "Loading tickets…", a message about access, a prompt to choose the Tickets database, or the error with a "Try again" button. No queue, except the rows F38 keeps. Pressing the button subscribes again and shows "Loading tickets…" until there is an answer; it writes nothing | An empty queue that reads as nothing to do; an error with no way back but reloading the page | screenshot and code review | worker |
| F37 | Title, Status, Authorized, Runner or Route not mapped | The block names the unmapped columns and shows no queue. Other columns are optional and read as empty when unmapped or restricted | A gate offered with no `Authorized` column | **None** | worker |
| F38 | The ticket query still loading, or failed; then "Try again" pressed (D10) | Loading with nothing loaded yet: "Loading tickets…". Failed: the error and a "Try again" button, which sends the query again. If rows were loaded before, they stay below the error, and below "Loading tickets…" during the retry, with authorize, triage and checkboxes disabled until a load succeeds. A retry that fails shows the error and the button again. A good result removes the error | A block that stays on the error with no way back: one failed load, then a good one on retry, must show the queue without a page reload. Also: a button that redraws without sending a request; a partial or empty queue with no error | automated test where the rule is outside React, code review, and one forced failure if the owner can produce it | worker; owner in Notion |
| F39 | More tickets than the query returns | "Showing the first N tickets. Counts and blockers cover loaded tickets only." | Counts that look complete | **None** | worker |
| F40 | A row whose title or status the viewer cannot read | Left out, with "N tickets are left out because you cannot read its title or status." ("1 ticket is") | A row with a blank status | **None** | worker |
| F41 | A blocker on a row that was left out or not loaded | Counted as open, as F9 | Authorize promising an immediate start | Partly: "a blocker counts until it is Done, Canceled or Duplicate" (a missing id) | worker |
| F42 | The implementation pull request (the Notion ID constraint under Design) | The `leaks` job in CI passes | A data source ID hard-coded in the block | CI: the `leaks` job in `.github/workflows/ci.yml` | worker |

Added by the ENG-24 amendment:

| Id | Input | Expected output | Wrong version it catches | Evidence type | Owner |
| --- | --- | --- | --- | --- | --- |
| F43 | A ticket created by following `docs/playbooks/decompose.md` or Follow-up ticket in `docs/playbooks/tracker.md`; then the block with `Recommended route` empty, unmapped or restricted (D6, D8, D9) | The live property exists with the options standard, deep, pi and swift. The new ticket has it set to the recommended route, the body still gives the reason, and `Route`, `Runner` and `Authorized` are empty or unticked. An empty, unmapped or restricted value reads as no recommendation and the block works. There is no `Recommended runner`. An agent adds the property, and fills in the open Backlog tickets from their bodies, only once the owner says so in a session (D8, D9); it lists what it wrote, and leaves empty a ticket whose body has no clear sentence | An agent setting `Route` instead; a required column that stops the block until it is mapped | A real ticket read back with a rows-mode query; automated test for the empty value | worker |
| F44 | The Authorize section | F8 to F11 of `specs/ENG-18/` apply to it, except as F48 says. Tick three rows, then block one (`Agent blocked`) or authorize it in Notion: it is deselected (F8), so the count and the panel drop it, and confirming does not write it. A ticket that stops being eligible after confirm is pressed and before its own write is skipped and named (F10) | A list of ids fixed when the panel opened, which writes a ticket that stopped being eligible; no check again after confirm; a ticket skipped without being named | automated test | worker; owner for a real write |
| F45 | An Authorize row, with a mouse and on a phone | Each row has a checkbox with a touch target of at least 44 by 44 px, labelled for a screen reader "Select ENG-n". Ticking highlights the row, apart from the highlight of the selected row. Tapping it does not open a gate or a peek, and writes nothing. No other section has checkboxes | A 16 px target; a tap on the box peeking; ticked and selected rows that look the same | screenshot, and code review of the size | worker; owner on a phone |
| F46 | `X` with an Authorize row selected; then on another row; then `J`, `X` after clicking a checkbox with the mouse | `X` ticks or unticks the selected Authorize row and does nothing elsewhere. F16 applies to it. After a checkbox is clicked or tapped, focus returns to the block, so the keys still work | Keys dead after the first click, because a checkbox is a field and F16 ignores keys in it | owner, in Notion, and code review | worker; owner |
| F47 | Zero, one, two and three rows ticked; then "Clear" | No bar with zero or one. From two, a bar shows "N selected", "Authorize N" and "Clear". "Clear" unticks every row and the bar goes. It writes nothing | A bar at one; "Clear" leaving a hidden tick that is written later | automated test for the threshold, screenshot | worker |
| F48 | "Authorize N" pressed (D7) | The panel of `specs/ENG-18/` F9 opens inside the block. The one exception to F9: when every ticked ticket has the same recommendation, no ticked ticket has a different `Route`, and the recommendation pairs with the Runner they share, or with Claude when none has one, that pair is preselected. Otherwise nothing is | A preselection from the first ticked ticket; a `Route` replaced without the owner choosing it | automated test | worker |
| F49 | A single gate open, then a second row ticked; `A` and `Enter` on an Authorize row with two or more ticked; then unticked down to one (D11, D12) | The gate closes and the rows' "Authorize" buttons are hidden. `A` and `Enter` open the bulk panel and do not write. With fewer than two ticked the buttons return, and `A` and `Enter` follow F17 and F15 | Two panels open at once; `Enter` twice writing several tickets | automated test where the rule is outside React, owner in Notion | worker; owner |
| F50 | The bulk panel open: "Cancel" or `Esc`; `J` or `K`; fewer than two rows left ticked; a write in progress | "Cancel" and `Esc` close it and keep the ticks. Moving the selection changes neither the panel nor the ticks. Below two ticked, the panel closes, unless a write is in progress or it is showing the result of one (`specs/ENG-18/` F11). During a write, "Cancel", `Esc`, "Clear", the checkboxes and `X` do nothing | A failure report closed by the tickets leaving the list; ticks changed while writing | automated test where the rule is outside React, owner in Notion | worker; owner |

Added by the ENG-58 amendment. Fixture P and the decisions are in [ENG-18](../ENG-18/spec.md#the-eng-58-amendment-choosing-a-project):

| Id | Input | Expected output | Wrong version it catches | Evidence type | Owner |
| --- | --- | --- | --- | --- | --- |
| F51 | Fixture P, Now, Alpha chosen (`specs/ENG-18/` D11, D14) | The strip, Needs you, Running and Up next cover Alpha only: ENG-101 and ENG-103 under Authorize, nothing under Agent blocked, Merge or Triage. The keys move over shown rows. ENG-103 still reads "after ENG-104" | A strip that counts every project; a blocker filtered out and shown as unknown | automated test | worker; owner for the keys |
| F52 | Fixture P, Alpha; then All projects (`specs/ENG-18/` D14) | "4 more need you outside this project.", counting the Needs you rows the picker hides ("1 more needs you outside this project."); no line when it is zero or under All projects. With nothing for Alpha, "Nothing is waiting on you." and the line both show | A count of hidden tickets rather than of rows that need the owner | automated test, screenshot | worker |
| F53 | ENG-101 and ENG-102 ticked and the bulk panel open, then Alpha; a gate open on ENG-102, then Alpha; a write in progress (`specs/ENG-18/` D15) | ENG-102 is unticked, and with one tick left the bar and panel go (F47, F50). The gate on a hidden ticket closes. During a write the picker is disabled, and a result on screen stays | A hidden ticket written; a gate open on a row that is not shown | automated test where the rule is outside React, owner in Notion | worker; owner |

- **Needs judgment**:
  - Whether the checkboxes, the bar and the bulk panel are usable on a phone and on a desktop (F45 to F50). The owner looks, in Notion.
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
  4. Keep the screen rows as they are, and check them by reading or in Notion: F1 to F3, F11, F13, F14, F16, F19 to F22, F25, F37, F39 to F41. CI checks F42.

  The ENG-24 amendment adds three implementation tickets. They touch the same files, so run them one at a time:
  5. Recommended route: the property and the backfill (D8, D9, each once the owner says so in a session), the column key, the documents and the gate. F17, F43.
  6. Try again after a failed load. F36, F38.
  7. Bulk authorize on the Now view. F15, F44 to F50. ENG-18's plan has a bulk authorize ticket for the Tickets tab; whichever is built second reuses the first one's code.
- **Write boundaries**: `control-room/`. Step 5 also edits `docs/schema.md`, `docs/playbooks/decompose.md` and `docs/playbooks/tracker.md` for the new property (Documents that change with it); in Notion it adds that property and fills it on the open Backlog tickets, as D8 and D9 allow, and changes nothing else there. A change to the gate rule also touches `docs/schema.md` and `docs/playbooks/tracker.md`, with ENG-7.
- **Dependencies**: Step 5 before step 7, for F48. No new package.
- **Preferred method**: change the lists in `model.ts` and cover them there. The worker may choose test names and whether to add screen tests.
- **Risk**: low for F6. Bulk authorize writes the gate for many tickets at once, so a mistake is wider; the owner accepted that for the Tickets tab under `specs/ENG-18/` D2, and merging this amendment accepts it for the Now view. A selection can change in the instant after the re-check of `specs/ENG-18/` F10.
- **Validation commands**: in `control-room/`, `npm ci`, `npm test`, `npm run check`; at the root, `node scripts/check-links.mjs`.
- **Release plan**: the owner merges, then deploys the block with the steps in `control-room/README.md`. For step 5, `Recommended route` is added to the database first, by an agent once the owner says so (D8), and after deploying the owner maps it in Data access.
