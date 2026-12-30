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

## Added by the ENG-58 amendment

Fixture P is under [Examples](spec.md#examples-1) in the amendment. A row marked D9 to D17 states the option in [spec.md](spec.md#decisions-1).

With a project chosen, the rows above change as follows:

- **Narrowed to that project's tickets:** F1 (groups and counts), F5 (a ticket matches the picker and every filter), F12, F13 and F14 (F27, F28) and F23.
- **F4:** the picker is not one of the tab's filters. Show and the other three start as before, and a remembered project (D12) is already chosen.
- **F6:** Now is still shown first. It is no longer unchanged: the picker narrows it (`specs/ENG-15/` F51, F52).
- **F8:** the picker is a filter, so what it hides is deselected (F30).
- **F15:** tickets are compared within one project, under All projects too (F29).
- **No change:** F2, F3, F7, F9 to F11 and F16 to F22, read for the tickets shown. Blockers are still read from every loaded ticket.

| Id | Input | Expected output | Wrong version it catches | Evidence type | Owner |
| --- | --- | --- | --- | --- | --- |
| F24 | Fixture P, the block opened (D10, D11) | One "Project" picker above the tab bar: "All projects", then each project that has a loaded ticket, by name, then "No project". The same choice holds on all three tabs and changing tab keeps it. Changing it writes nothing | A picker per tab; projects with no ticket listed | automated test, screenshot | worker |
| F25 | The deployed block with Projects connected and `Name` mapped (D9) | Each ticket falls under the name of the project its `Project` relation points to. A renamed project shows its new name without a reload. The only new grant is `page.read` on the projects data source | A relation id and a row id that never match, so every ticket is unknown; an update or workspace grant | screenshot, code review of `index.ts` | worker for the review, owner in Notion |
| F26 | Fixture P, Alpha, Tickets tab, then Workstream `docs` | "Backlog 2" with ENG-101 and ENG-103; then ENG-103 alone. ENG-103 still reads "after ENG-104". The Workstream, Priority and Runner choices come from Alpha's tickets, and a chosen value stays offered | ENG-104 shown as "unknown" because it was filtered out before the join | automated test | worker |
| F27 | Fixture P, Alpha, Waves tab | ENG-101 in Can start now, ENG-103 in After one merge "after ENG-104", nothing in Started. Placement is computed from every loaded ticket, then narrowed | ENG-103 under Can start now because its blocker is in another project | automated test | worker |
| F28 | Fixture P, All projects, then Alpha (D16) | "Width 2 · Depth 2", then "Width 1 · Depth 2". Width counts shown tickets only | Depth 1 for Alpha; width counting Beta | automated test | worker |
| F29 | Fixture P, All projects; then ENG-102 moved to Alpha (D17) | No warning; then ENG-101 and ENG-102 name each other. It holds with Projects not connected, as long as `Project` is mapped | A warning across projects | automated test | worker |
| F30 | Tickets tab, All projects, ENG-101 and ENG-102 ticked, then Alpha; a write in progress (D15) | ENG-102 is unticked and stays unticked on return to All projects. Under All projects, tickets of several projects can be authorized together. During a write the picker is disabled. A result already on screen stays | A hidden ticket authorized; the picker changed in the middle of a run | automated test | worker |
| F31 | Alpha chosen, then the page reloaded (D12) | Alpha is chosen again, in the same browser. Nothing is written to Notion | A choice stored in a Notion property | automated test for the fallback rules, owner in Notion | worker, owner |
| F32 | Fixture P, "No project" chosen; then every ticket given a project (D13) | ENG-106 alone; then no "No project" entry, and the block shows All projects | A ticket with no project listed nowhere | automated test | worker |

Negative cases:

| Id | Input | Expected output | Wrong version it catches | Evidence type | Owner |
| --- | --- | --- | --- | --- | --- |
| F33 | Projects not connected, `Name` unmapped, unreadable, loading or failed (D9) | No picker, every ticket, and the line in [spec.md](spec.md#failure-states-1) (none while loading). Projects never holds back the tickets | Now left on "Loading tickets…" or an error because Projects failed | automated test for the rules, screenshot | worker |
| F34 | `Project` not mapped on Tickets | No picker, every ticket, and its line. The column is optional | `Project` made a required column | automated test, screenshot | worker |
| F35 | A project row the viewer cannot read; a remembered project with no loaded ticket; `localStorage` that throws | "Unknown project"; All projects; All projects and no error | A blank block; an empty view for a project that no longer exists; a restored choice discarded before the tickets have loaded | automated test | worker |

## Added by the ENG-95 amendment

The picker holds any number of entries (D10 (b)). Decisions are in [spec.md](spec.md#decisions-2). The rows above change as follows:

- **F24:** the picker is a group of checkboxes labelled "Project", in the same order.
- **F26 to F28, F30, F32, and `specs/ENG-15/` F51 to F53:** "Alpha" or "No project" chosen means ticked alone. With several ticked, "the project" reads as all of them together.
- **F31:** the whole choice is kept, not one project (F56).
- **F35:** a remembered project with no loaded ticket is left out. All projects shows only if no other holds (F56).
- **No change:** F25, F29, F33 and F34. Tickets are still compared within one project (D17), however many are ticked.

| Id | Input | Expected output | Wrong version it catches | Evidence type | Owner |
| --- | --- | --- | --- | --- | --- |
| F54 | Fixture P, Beta then Alpha ticked; then Beta unticked and "No project" ticked (D20) | Every ticket but ENG-106 on all three tabs; then ENG-101, ENG-103 and ENG-106. "Width 2 · Depth 2" for Alpha and Beta. Nothing is written | Only the last one ticked is shown; tabs that differ | automated test | worker |
| F55 | Fixture P, nothing ticked; All projects pressed; Alpha and Beta ticked, then All projects; Alpha ticked and unticked; ENG-101 and ENG-102 ticked for bulk authorize, then Beta unticked (D18, D19) | All projects is ticked exactly when nothing else is, pressing it then changes nothing, and it clears the rest. ENG-102 is unticked and stays so. It works with Tab and Space, and every entry is 44px tall on touch | A state with nothing ticked and nothing listed; a hidden ticket authorized | automated test; keys and height in a browser | worker |
| F56 | Two entries ticked, then a reload; a value kept by the earlier picker; a remembered project not offered, then offered; the same, with the owner changing the choice in between; a kept value that is no list (D21) | Both are ticked again; the earlier choice holds; the rest hold and the missing one comes back; what was ticked on screen is what stays; All projects and no error | The choice lost on the first load after the deploy; a project that comes back after the owner changed the choice | automated test | worker |
| F57 | Fixture P, Now: Alpha; then Beta too; then "No project" too | "4 more need you outside this project."; "1 more needs you outside these projects."; no line | "this project" with several ticked | automated test | worker |

## Added by the ENG-96 amendment

The entries are in a list that a button opens (D18 (b)). Decisions are in [spec.md](spec.md#decisions-3). The rows above change as follows:

- **F24:** the picker is a group labelled "Project" with one button. The entries are in the list it opens, in the same order, All projects first.
- **F30:** during a write the button is disabled, and so is every entry of a list that is open.
- **F55:** the entries are ticked in the open list. The button and the filter box are 44px tall on touch too.
- **No change:** every other row. "Chosen" and "ticked" mean the same as before, whether the list is open or not.

| Id | Input | Expected output | Wrong version it catches | Evidence type | Owner |
| --- | --- | --- | --- | --- | --- |
| F58 | Fixture P, the list closed: nothing ticked; Alpha; Alpha and Beta; Alpha and "No project"; a project with a very long name alone (D22) | "All projects"; "Alpha"; "2 projects"; "2 projects"; the name, cut off with an ellipsis. No entry is on screen while the list is closed. The picker is one line at 320px and at full width, with 40 projects too | A button that always says "Project"; a second line | automated test; width in a browser | worker |
| F59 | The button pressed; Alpha, then Beta ticked; 40 projects | The list opens and stays open while entries are ticked. The views and the button change with each tick. The list is at most 320px tall and scrolls | A list that closes on each tick; a list as long as the block | automated test; height in a browser | worker |
| F60 | 8 projects; 9 projects; "aL" typed; a text that fits none; a ticked project that the text hides; the list closed and opened (D23, D24) | No filter box; a box labelled "Filter projects". Only the entries whose name contains the text are listed, in either case, below All projects. "No match." The hidden project stays ticked. The box is empty again | A filter that unticks what it hides; a filter that outlives the list and hides projects later | automated test | worker |
| F61 | The list open: `Esc`; the button; a press elsewhere in the block; `Tab` past the last entry; a press inside the list | It closes the first four times and stays open the fifth. After `Esc` the focus is on the button. What was pressed elsewhere still does its own action. Nothing ticked is lost | A list that only the button closes; focus lost to the page after `Esc` | automated test; focus in a browser | worker |
| F62 | A block shorter than the list, opened (D25); a press on the Notion page outside the block | The whole list can be seen, and the block is its old height once it is closed. The press closes the list, because the frame loses focus | A list cut off by the frame; one that stays open over the view | height in a browser; the frame's loss of focus by automated test; both in Notion | worker; owner in Notion |
| F63 | From the keyboard only; `J`, `X`, `1`, `Enter` and `Esc` in the list or its box, with a row selected and a form open on Now; a phone (D24) | `Enter` or `Space` opens the list, `Tab` moves through it and `Space` ticks. The button says whether the list is open to a screen reader. No key reaches the Now view: the selection, the ticks and the form are as they were. On touch, opening does not bring up the keyboard | Typing a project's name triages a ticket; `Esc` closing the form behind the list | automated test; keys in a browser | worker; owner on a phone |
