# ENG-18: the Tickets and Waves tabs of the control room

> Owner's test: could two reasonable engineers read this and build different things?

## User

The owner of the Tickets database, choosing what to authorize next.

## Problem

The block shows only what needs the owner now and what is running. It cannot list every ticket, or show which tickets could run side by side and which wait behind others.

## Current behavior

Read on `main` at `e88c633`, not observed in a live workspace.

- The block is one screen (`ControlRoom.tsx`): a status strip, Needs you, Running and Up next. It has no tabs.
- `App.tsx` runs one query for every ticket, at most 999 rows, and handles the loading, access, unmapped-column and over-limit states.
- `model.ts` has `openBlockers` (a blocker is open unless Done, Canceled or Duplicate; one that is not loaded is open), `byPriority` and `gateWrite`.
- The block does not read `Workstream`.

## Desired outcome

Three tabs: **Now** (the screen as it is), **Tickets** (a dense, grouped, filtered list) and **Waves** (the open tickets placed by what they wait for). Now is shown when the block opens.

## Non-goals

- Building either tab in this pull request.
- The project header, any new property on Tickets, and the ticket header.
- Changing the Now view. ENG-15, ENG-16 and ENG-17 specify it.
- Grouping by Project. Filtering by Project was also left out here; the [ENG-58 amendment](#the-eng-58-amendment-choosing-a-project) adds it.
- Saved views, a text search, a per-viewer choice of columns, and new keyboard shortcuts.

## Terms

- **Open**: not Done, Canceled or Duplicate.
- **Started**: In Progress, Rework, In Review or Merging.
- **Not started**: any other open status (Triage, Watch, Backlog, Ready for Agent).
- **Free**: has no open blocker, and its blocker list was read in full.

## Examples

The examples follow the [Decisions](#decisions).

**Tickets tab.** A row reads: `ENG-20 · Add the tab bar · High · control-room · after ENG-19 · 2d`. Rows sit under status headings with a count, such as "Backlog 4".

**Waves tab.** Given these tickets, all in Backlog except ENG-19 (In Review) and ENG-12 (Done, so closed):

| Ticket | Workstream | Blocked by | Placed |
| --- | --- | --- | --- |
| ENG-12 (Done) | control-room | none | Nowhere |
| ENG-19 (In Review) | control-room | none | Started |
| ENG-20 | control-room | ENG-12 | Can start now |
| ENG-21 | control-room | none | Can start now |
| ENG-22 | foundation | ENG-19, ENG-20 | After one merge |
| ENG-23 | foundation | ENG-22 | Later |

The header reads "Width 2 · Depth 3". ENG-20 and ENG-21 each carry a warning: "Same workstream as ENG-21", "Same workstream as ENG-20". Depth is 3 for the chain ENG-19, ENG-22, ENG-23.

## Failure states

| State | What the owner sees | What is left unchanged |
| --- | --- | --- |
| Tickets still loading, unreadable, not connected, a required column unmapped, or a failed query | The same message as the Now view, on every tab; no list | Nothing is written |
| More than 999 tickets, or unreadable rows | The Now view's notice, above every tab. A blocker that was not loaded counts as open | Nothing is written |
| A blocker that cannot be read, or a blocker list too long to read | The ticket is in Later, marked "Blocker unknown" | Nothing is written |
| Tickets that block each other in a loop | Each is in Later, marked "Blocker loop" | Nothing is written |
| `Workstream` not mapped | No Workstream chips or filter, and on Waves "Map Workstream in Data access to see workstream warnings." | Everything else works |
| No ticket matches the filters | "No ticket matches these filters." | The filters stay as chosen |
| A write fails during bulk authorize | Which tickets were authorized, which were not, and the error | Tickets already written stay written; the rest are untouched |

## Decisions

All are **decided**. The owner answered each one in the session on 2026-12-29.

| Disputed case | Options and what each costs | Recommendation | Decision | Decided by | Blocks |
| --- | --- | --- | --- | --- | --- |
| **D1.** Which properties does a Tickets row show by default, after number and title? | (a) Priority, Workstream, open blockers, blocked flag, age. Short rows; Runner and Route need a peek. (b) (a) plus Runner and Route, and risk. Fuller, wraps sooner on a narrow page. (c) Every bound property, including Source, Attempts, PR and `Agent status`. Nothing hidden, no longer dense | (a) | (a) | the owner, in the session, 2026-12-29 | F3 |
| **D2.** Is bulk authorize in the first version? | (a) No. Authorize one at a time on Now; nothing new can write. (b) Yes, one Runner and Route for all selected, as F8 to F11. One action authorizes many tickets, so a mistake is wider. (c) Yes, with Runner and Route chosen per ticket. Fewer wrong routes, a larger panel | (b): wide waves (D16 in `docs/decisions.md`) are many tickets to authorize | (b) | the owner, in the session, 2026-12-29 | F8 to F11 |
| **D3.** In what order are the status groups on Tickets? | (a) Closest to done first: Merging, In Review, Rework, In Progress, Ready for Agent, Backlog, Triage, Watch, Done, Canceled, Duplicate. (b) Lifecycle order, as the Now strip: Triage first. Matches the strip, but puts unsorted work on top | (a) | (a) | the owner, in the session, 2026-12-29 | F1 |
| **D4.** Which filters, and are closed tickets shown at first? | (a) Show (Open or All; Open at first), Workstream, Priority, Runner. (b) The same, All at first. Finished work buries open work. (c) Show only. Less to build, no way to see one workstream | (a) | (a) | the owner, in the session, 2026-12-29 | F4, F5 |
| **D5.** What does "After one merge" mean? | (a) One round: every open blocker is free, so one round of merges releases the ticket, even if that is several merges. (b) Literally one: exactly one open blocker, and it is free. A ticket behind two free blockers shows as Later | (a) | (a) | the owner, in the session, 2026-12-29 | F12 |
| **D6.** Where do started tickets go on Waves? | (a) A separate Started row above the three columns. Columns hold only work not yet started. (b) In the columns, with their status. "Can start now" then holds tickets already running. (c) Left out. A dependent's blocker is then invisible | (a) | (a) | the owner, in the session, 2026-12-29 | F13 |
| **D7.** How are width and depth counted? | Width: (a) Backlog and Ready for Agent tickets in Can start now that are not blocked (`Agent blocked`); (b) every ticket in the column, so Triage and Watch inflate it; (c) only tickets a worker could take now (authorized, allowed pair), which hides what authorizing would add. Depth: (i) tickets in the longest chain of open tickets, started ones included; (ii) merges before the last ticket can start, one less | (a) and (i) | (a) for width, (i) for depth | the owner, in the session, 2026-12-29 | F14 |
| **D8.** What is compared for the Workstream warning? | (a) Only the tickets counted in width, with each other. (b) Also against started tickets in the same workstream. Catches more clashes, and warns for as long as anything in the lane is running | (a): it is what ENG-18 asks | (a) | the owner, in the session, 2026-12-29 | F15 |

## The ENG-58 amendment: choosing a project

Adds one project picker that narrows Now, Tickets and Waves. It reverses the filtering half of a non-goal above, and the non-goal on changing the Now view for the picker only. It changes the meaning of F1, F4, F5, F6, F8, F12 to F15 and F23 here ([checks.md](checks.md#added-by-the-eng-58-amendment) says how), adds F24 to F35, and adds F51 to F53 to [ENG-15](../ENG-15/spec.md), which lists the rows it changes there. D9 to D17 under [Decisions](#decisions-1) are decided.

- **Problem**: every view mixes the tickets of all projects. It becomes hard to read once several projects' tickets are in the database.
- **Current behavior**, read on `main` at `77ed7b2`, not observed in a live workspace:
  - The block binds one data source, Tickets, with read and update grants on it and `github.com` for links (`control-room/src/index.ts`). It does not read `Project` or `Repo`.
  - One query loads every ticket, at most 999, and all three tabs use it. The Tickets tab has Show, Workstream, Priority and Runner filters. Now and Waves have none. A reload resets the tab, the filters and the ticks.
  - The Waves workstream warning compares workstream names only, although `docs/schema.md` says options are added per project.
- **What the SDK allows** (`@notionhq/custom-blocks` 0.10.3, its documentation; none of this was tried live):
  - A `relation` value is a list of page ids, with no titles.
  - Reading a related page needs a `page.read` grant that covers it: here, a second data source bound to Projects.
  - A `rollup` reads as "stored plain text" and is not evaluated, so it may read as empty.
  - There is no settings store for a block. Browser `localStorage` may be blocked in an embedded frame.
- **Desired outcome**: the owner picks a project once, and Now, Tickets and Waves show its tickets only, without losing sight of work that waits for them elsewhere.
- **Non-goals**: grouping by project, a project header, saved views, a filtered server query, any change to the ticket header, the migration, and building this.

### Examples

The picker is labelled "Project" and sits above the tab bar. Its first entry is "All projects". Fixture P, with two projects, Alpha and Beta:

| Ticket | Project | Status | Workstream | Blocked by |
| --- | --- | --- | --- | --- |
| ENG-101 | Alpha | Backlog | core | none |
| ENG-102 | Beta | Backlog | core | none |
| ENG-103 | Alpha | Backlog | docs | ENG-104 |
| ENG-104 | Beta | In Review | none | none |
| ENG-105 | Beta | In Progress, `Agent blocked` | none | none |
| ENG-106 | none | Triage | none | none |

- **All projects.** Now lists six rows under Needs you. Waves reads "Width 2 · Depth 2", and ENG-101 and ENG-102 carry no warning, being in different projects.
- **Alpha.** Now lists ENG-101 and ENG-103 under Authorize, and says "4 more need you outside this project." Tickets shows "Backlog 2". Waves puts ENG-101 in Can start now and ENG-103 in After one merge, "after ENG-104", and reads "Width 1 · Depth 2".

### Failure states

| State | What the owner sees | What is left unchanged |
| --- | --- | --- |
| Projects not connected, `Name` not mapped, unreadable, still loading or failed | No picker; every ticket, as today; one line, "Connect Projects in Data access to choose a project." (while loading, nothing) | Nothing is written; everything else works |
| `Project` not mapped on Tickets | No picker; every ticket; "Map Project in Data access to choose a project." | The same |
| A ticket's project cannot be read | Its picker entry is "Unknown project" | The ticket is still listed |
| The remembered project has no loaded ticket, or storage is blocked | "All projects" | Nothing is written |

### Decisions

All are **decided**. The owner answered each one in the session on 2026-12-29.

| Disputed case | Options and what each costs | Recommendation | Decision | Decided by | Blocks |
| --- | --- | --- | --- | --- | --- |
| **D9.** How does the block learn a ticket's project? | (a) The `Project` relation, with Projects as a second data source, read only. Real project names, nothing to keep by hand. After deploying, the owner connects Projects, maps `Name` and approves the wider access; the block can then read every project row's properties. (b) The `Repo` rollup on Tickets. No new access. The SDK may return nothing for it, which only a deployed trial can tell; it names repositories, and merges projects that share one. (c) A new select on Tickets naming the project. No new access; a second copy of the relation that every ticket writer must keep | (a) | (a) | the owner, in the session, 2026-12-29 | F24, F25, F33, F34 |
| **D10.** One project at a time, or several? | (a) One, or All projects: an ordinary select. Two projects cannot be seen together without the rest. (b) Several. A custom control, more to build and to check on a phone | (a) | (a), replaced by (b) in [the ENG-95 amendment](#the-eng-95-amendment-several-projects-at-once) | the owner, in the session, 2026-12-29; (b) the owner, in a session, 2026-12-30 | F24, F26, F54 to F57 |
| **D11.** One picker, or one per tab? | (a) One above the tab bar, for all three tabs. (b) Each tab has its own. Now can stay wide while Waves is narrow; three choices to keep track of | (a) | (a) | the owner, in the session, 2026-12-29 | F24, F26, F27, F51 |
| **D12.** Is the choice remembered? | (a) No. Every load starts at All projects, as the other filters do. Chosen again each time. (b) Yes, in this browser's `localStorage`. Each device has its own, it may not work where the browser blocks storage, and the block can open already narrowed. (c) Yes, in Notion, so every device agrees. Needs a new property and more write access | (b), with D14 (a) so that a narrowed view says what it hides | (b) | the owner, in the session, 2026-12-29 | F31 |
| **D13.** A ticket with no project | (a) Listed under All projects, and under a "No project" entry that appears only when there is such a ticket. (b) Listed under every project. Cannot be missed, and adds noise to each. (c) Listed under All projects only | (a) | (a) | the owner, in the session, 2026-12-29 | F32 |
| **D14.** What does a narrowed Now show? | (a) Everything on Now follows the picker, strip included, plus "N more need you outside this project." when N is above zero. (b) The same without that line. A blocked agent elsewhere is invisible. (c) Needs you ignores the picker; the strip, Running and Up next follow it. Nothing is missed, and the longest list is not narrowed | (a) | (a) | the owner, in the session, 2026-12-29 | F51, F52 |
| **D15.** Ticked tickets that the picker then hides | (a) They are unticked, as F8 does for any filter. Ticking again after switching back. (b) The ticks are kept, but hidden tickets are not authorized and the count says so. A tick can come back unnoticed. (c) Kept and authorized while hidden. Breaks the binding rule that only listed tickets are written | (a) | (a) | the owner, in the session, 2026-12-29 | F30, F53 |
| **D16.** Depth, with a project chosen and a blocker in another | (a) The longest chain that ends at a shown ticket, counting open blockers from any project: the real wait. (b) Shown tickets only. Smaller, and can read 1 while a ticket waits | (a) | (a) | the owner, in the session, 2026-12-29 | F28 |
| **D17.** Do tickets of different projects with the same workstream name warn each other? | (a) No. Compare within one project; a lane is a set of files in one repository. (b) Yes, as built. Right only if two projects share files | (a) | (a) | the owner, in the session, 2026-12-29 | F29 |

## The ENG-95 amendment: several projects at once

Lets the picker of the ENG-58 amendment hold several projects. It reverses D10, changes F24, F26 to F28, F30 to F32 and F35 here and F51 to F53 in [ENG-15](../ENG-15/spec.md) as [checks.md](checks.md#added-by-the-eng-95-amendment) says, and adds F54 to F57. The amendment and the build are in one pull request, on the owner's instruction in the session.

- **Problem**: the owner can see one project or all of them, and no two together.
- **Desired outcome**: the owner ticks any number of projects, and Now, Tickets and Waves show the tickets of all of them.
- **Non-goals**: a picker for each tab (D11 stands), a choice shared between devices (D12 stands), grouping by project, and any new access.
- **Example**, on Fixture P: with Alpha and Beta ticked, every ticket but ENG-106 is listed, and Now says "1 more needs you outside these projects."

### Decisions

The owner decided D10 (b) in a session on 2026-12-30. Asked whether the selector is single or multi select, the owner's words were: "It should be the latter." D18 to D21 are the building agent's choices, made when the owner asked for the work in one go. **The owner confirms them by merging.**

| Case | Options and what each costs | Chosen | Decided by | Blocks |
| --- | --- | --- | --- | --- |
| **D18.** What is the control? | (a) A row of checkboxes that wraps, always in view. No menu to open, and native keys and touch. Takes a second line on a phone, and more with many projects. (b) A button that opens a checklist. One line whatever the number, but focus, closing and an outside click are ours to build, inside an embedded frame | (a), replaced by (b) in [the ENG-96 amendment](#the-eng-96-amendment-the-picker-is-a-dropdown) | (a) the agent; (b) the owner, in a session, 2026-12-30 | F24, F55, F58 to F63 |
| **D19.** What does nothing ticked mean? | (a) All projects. That entry is ticked when no other is, and ticking it clears the rest. (b) No ticket at all. An empty view that says nothing | (a) | the agent; the owner by merging | F55 |
| **D20.** Do "No project" and "Unknown project" combine with projects? | (a) Yes, they are entries like the others. (b) No, each stands alone. One more rule to learn | (a) | the agent; the owner by merging | F54 |
| **D21.** A remembered project that is not offered | (a) Left out while the others hold, and back once it is offered. A change by the owner replaces what is remembered with what is ticked on screen. (b) Any missing one resets the choice to All projects. One finished project would undo the rest | (a) | the agent; the owner by merging | F56 |

## The ENG-96 amendment: the picker is a dropdown

Puts the entries of the picker in a list that a button opens. It reverses D18, changes F24, F30 and F55 as [checks.md](checks.md#added-by-the-eng-96-amendment) says, and adds F58 to F63. What can be chosen and what a choice does stay as they are: D10 to D12, D15 and D19 to D21 stand. No row of [ENG-15](../ENG-15/spec.md) changes. The amendment and the build are in one pull request, on the owner's instruction in the session.

- **Problem**: every project is a checkbox that is always in view, so the picker takes more lines with each project.
- **Desired outcome**: the picker takes one line, however many projects there are, and the owner still ticks any number of them.
- **Non-goals**: any change to the rules in `projects.ts` on what is offered, ticked or remembered; arrow keys in the list; grouping or sorting projects in another way.
- **What the SDK does** (`@notionhq/custom-blocks` 0.10.3, read in its code): it has no dropdown. It reports the height of `#root` to Notion and nothing that floats over it, so a list that floats is cut off in a short block unless `#root` grows.
- **Example**, on Fixture P: the button reads "All projects". Opened, the list has All projects, Alpha, Beta and No project. With Alpha ticked the button reads "Alpha", and with Beta too, "2 projects". The list is still open.

### Decisions

The owner decided D18 (b) in a session on 2026-12-30, after seeing the row of checkboxes deployed: "is there not a dropdown menu with checkable boxes? this isn't going to scale if I get a lot of projects". The owner was then shown the button's three texts, the list that stays open, a filter box "once there are more than about eight projects" and the three ways to close it, and answered "File the ticket" and "Do both in one PR". The details in D22 to D25 are the building agent's choices. **The owner confirms them by merging.**

| Case | Options and what each costs | Chosen | Decided by | Blocks |
| --- | --- | --- | --- | --- |
| **D22.** What does the button say with several ticked? | (a) A count, "3 projects". "No project" and "Unknown project" count too, being entries like the others (D20). The names are in the button's tooltip. (b) The names, cut off when they do not fit. Two long names already hide the second | (a) | the agent, as shown to the owner; the owner by merging | F58 |
| **D23.** When is there a filter box? | (a) With more than 8 entries besides All projects. (b) Always. A box to skip when there are three projects | (a) | the agent, as shown to the owner; the owner by merging | F60 |
| **D24.** Where does the focus go on opening? | (a) To the filter box with a mouse, so the owner can type at once. On a touch screen it stays on the button, because the keyboard would cover the list. (b) Always to the box. (c) Never | (a) | the agent; the owner by merging | F60, F63 |
| **D25.** How does the list fit in the frame? | (a) It floats over the view, and the block is at least 480px tall while it is open. A shorter block grows, then shrinks again. (b) It pushes the view down. Everything jumps on each opening | (a) | the agent; the owner by merging | F62 |
