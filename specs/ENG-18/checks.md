# Checks: the Tickets and Waves tabs

> Owner's test: would each check fail on a plausible wrong implementation? What still needs judgment?

Ids are permanent. Never renumber or reuse one. Mark a dropped requirement `withdrawn` and keep its row.

Terms (open, started, not started, free) are in [spec.md](spec.md#terms). A row marked with a decision (D1 to D8) states the option in [spec.md](spec.md#decisions).

Fixture W: the six tickets under Examples in [spec.md](spec.md#examples). ENG-12 is Done and blocks ENG-20. Fixture T: at least one ticket in each of the eleven statuses, with each priority and none, two workstreams and none, and two runners.

## Requirements

| Id | Input | Expected output | Wrong version it catches | Evidence type | Owner |
| --- | --- | --- | --- | --- | --- |
| F1 | Fixture T, Tickets tab, Show All (D3) | One group per status that has a ticket, in the order Merging, In Review, Rework, In Progress, Ready for Agent, Backlog, Triage, Watch, Done, Canceled, Duplicate, each with its count. Empty groups are hidden. A status not in this list gets its own group at the end | Alphabetical groups; a new status option dropping its tickets | automated test | worker |
| F2 | Several tickets in one group | Open groups: Urgent, High, Medium, Low, none, then lowest number, no number last (`byPriority`). Closed groups: last edited first | Closed groups ordered by priority; a missing number sorting as 0 | automated test | worker |
| F3 | A ticket with a priority, a workstream, two open blockers, `Agent blocked` ticked, and one with none of these (D1) | The row shows number, title, priority, workstream, "after ENG-n, ENG-m" ("unknown" for one not loaded), "blocked" and age, and no other property. An absent value shows nothing. Clicking the title opens a side peek | Closed blockers named; empty chips; the click writing | automated test for the values, screenshot for the row | worker |
| F4 | Tickets tab just opened on Fixture T (D4) | Show is Open: no Done, Canceled or Duplicate row. Workstream, Priority and Runner are Any. Choosing All adds the closed groups | Closed tickets listed at first | automated test | worker |
| F5 | Two filters set at once, such as Workstream `control-room` and Priority High (D4) | Only tickets that match both. Each filter also offers "None" for tickets without a value. Group counts follow the filtered rows. Filtering happens in the browser on the loaded tickets | Either filter alone matching (an "or"); counts of unfiltered rows | automated test | worker |
| F6 | The block opened, then each tab chosen | Now is shown first and is unchanged. Tickets and Waves are reachable by tab buttons that expose which is selected. Changing tab writes nothing | Tickets as the first tab; the Now keys acting on another tab | screenshot, and a key press on the Tickets tab | worker, owner in Notion |
| F7 | A Tickets or Waves tab open while a ticket changes in Notion | The list redraws from the live query, with no reload | A list copied once at open | screenshot or recording | owner, in Notion |
| F8 | Tickets tab with rows in several statuses (D2) | Only a Backlog ticket that is not authorized and not blocked (`Agent blocked`) can be selected, one checkbox each. There is no select-all. A selected ticket that a filter hides, or that stops being eligible, is deselected | An In Progress ticket selectable; a hidden ticket authorized | automated test | worker |
| F9 | Two or more selected, "Authorize selected" chosen (D2) | A panel lists each number and title, with any Runner and Route it already has, and one Runner and Route choice offering only the pairs in `docs/schema.md`. Nothing is preselected and nothing is written until a pair is chosen and "Authorize N tickets for Runner · route" is pressed | One click authorizing; a preset route overwritten without being shown | automated test for the pairs, screenshot | worker |
| F10 | Confirming the panel (D2) | Each ticket gets the gate write of the Now view (F16), one update per ticket, one at a time, after checking again that it is still eligible. One that no longer is, is skipped and named | A second, different gate write; a ticket ticked elsewhere written again | automated test | worker; owner for a real write |
| F11 | The second of three writes fails (D2) | No further write starts. The panel names what was authorized, what was not, and the error. Nothing is undone. While writing, the confirm button is disabled | Carrying on silently; a double click writing twice | automated test | worker |
| F12 | Fixture W, Waves tab (D5) | Placement, one rule: a ticket that is free is in **Can start now** (ENG-20, ENG-21); a ticket that is not free, whose open blockers are all loaded and free, is in **After one merge** (ENG-22); every other open ticket not started is in **Later** (ENG-23). A closed blocker does not count, so ENG-20 is free | ENG-22 in Later because it has two blockers; ENG-23 in After one merge; a closed blocker still counted, which puts ENG-20 in After one merge and ENG-22 in Later | automated test | worker |
| F13 | Fixture W (D6) | ENG-19 is in Started, above the columns, with its status, and in no column. It still counts as ENG-22's open blocker. Closed tickets appear nowhere: ENG-12 is in no column and not in Started | An In Review ticket under Can start now; its dependent moving up before the merge; the Done ENG-12 placed under Can start now | automated test | worker |
| F14 | Fixture W; then no open tickets; then ENG-24, blocked by nothing, in Triage is added (D7) | "Width 2 · Depth 3"; "Width 0 · Depth 0"; with ENG-24, still Width 2. Width counts the Backlog and Ready for Agent tickets in Can start now that are not `Agent blocked`; an `Agent blocked` one is shown and not counted. Depth counts the tickets in the longest chain of open tickets, started ones included | Width counting Triage or Started; depth counting columns or merges | automated test | worker |
| F15 | Fixture W; then two tickets with no workstream in Can start now (D8) | Only the tickets counted in width are compared, with each other. ENG-20 and ENG-21 each name the other; with three, each names the other two. No warning for an empty workstream, for tickets in different columns, or against ENG-19 | "No workstream" treated as a lane; ENG-22 and ENG-23 flagged | automated test | worker |
| F16 | The gate write, on any tab | One update sets `Authorized`, `Runner`, `Route` and Status Ready for Agent, built by `gateWrite` in `model.ts`, which refuses any other pair. This is the Now view's write (ENG-15 F18 in its draft, pull request #48) | Status left in Backlog; a disallowed pair written | automated test (`the gate write sets all four properties, or throws`) and code review | worker |
| F17 | Cards on Waves | Number, title (click peeks), status, workstream and open blockers. In each column the order is `byPriority` | A card that writes; order by last edit | screenshot | worker |

## Negative cases

| Id | Input | Expected output | Wrong version it catches | Evidence type | Owner |
| --- | --- | --- | --- | --- | --- |
| F18 | A blocker that was not loaded, or `hasMore` on a blocker list | The ticket is in Later, marked "Blocker unknown". A dependent of it is in Later. It adds 1 to the chain length for the unknown blocker | An unknown blocker treated as closed or as free | automated test | worker |
| F19 | ENG-30 blocked by ENG-31 and ENG-31 by ENG-30, and ENG-32 blocked by ENG-30 | ENG-30 and ENG-31 are in Later, marked "Blocker loop"; ENG-32 is in Later. The tab renders, and depth leaves out the loop and what waits on it | Endless recursion; a blank tab | automated test | worker |
| F20 | `Workstream` not mapped | The message in [spec.md](spec.md#failure-states); no warnings, chips or Workstream filter; the block still loads | The column made required | automated test for the rules, screenshot | worker |
| F21 | Loading, unreadable, not connected, unmapped required column, failed query, more than 999 tickets, unreadable rows | Each tab shows what Now shows today: the message instead of a list, or the notice above it | An empty list that reads as no tickets | screenshot or code review | worker |
| F22 | Filters that match nothing; an unfiltered database with no tickets | "No ticket matches these filters."; "No tickets." | A blank tab | automated test or screenshot | worker |
| F23 | The deployed block on a database where a ticket is Done: Tickets with Show All | The Done ticket is listed. The query in `App.tsx` has no filter | A live query that leaves out closed tickets, which F4 and F12 pass because their input is handed to them | screenshot, and code review of the query | worker for the review, owner in Notion |

## Needs judgment

Whether the rows are dense enough and the three columns readable at the width of the owner's page. The owner looks, in Notion.
