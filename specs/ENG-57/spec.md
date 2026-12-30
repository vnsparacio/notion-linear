# ENG-57: move every Linear ticket to Notion, closed ones included

> Owner's test: could two reasonable engineers read this and build different things?

This spec revises [the migration plan](../../docs/migration-plan.md). It moves nothing. The owner's answers are under [Decisions](#decisions). What the owner still owes is under [Still open](#still-open).

**Amended by ENG-81:** P3 and P6 are decided, P7 and P8 are new and open, and the two date properties exist. Which requirement ids change is in [checks.md](checks.md#what-eng-81-changed).

## User

The owner, picking up a project that was last worked on in Linear, and the agents that then work its tickets.

## Problem

The plan moves open tickets only. A project picked up again would start in Notion without its history.

## Current behavior

The plan on `main` at `77ed7b2`:

- moves tickets that are open, and leaves closed ones in Linear as the archive;
- leaves this repository's own `NL-n` tickets out, although [AGENTS.md](../../AGENTS.md#transition) says the migration moves the open ones;
- folds comments into the ticket body, drops dates and status history, and drops every relation to a closed ticket;
- stops the run on any difference in a body, formatting included;
- has no rule for the pull requests linked to a ticket.

**What is in Linear.** Read on 2026-12-29 between 19:43 and 19:46 UTC through the Linear connector, with archived and deleted tickets asked for as well: the connector returned none. Nothing was written. Teams A, B and C are the plan's; team D is this repository's own `NL-n` tracker.

| | A | B | C | D | Total |
| --- | --- | --- | --- | --- | --- |
| Tickets | 132 | 27 | 250 | 50 | **459** |
| Open | 59 | 3 | 0 | 7 | 69 |
| Closed: Done | 68 | 24 | 239 | 42 | 373 |
| Closed: Canceled | 3 | 0 | 4 | 1 | 8 |
| Closed: Duplicate | 2 | 0 | 7 | 0 | 9 |
| Linear projects | 7 | 1 | 0 | 0 | 8 |
| Tickets in no Linear project | 4 | 0 | 250 | 50 | 304 |
| Comments, replies included | 82 | 48 | 429 | 86 | 645 |
| Blocked-by relations | 57 | 15 | 215 | 19 | 306 |
| of those, with a closed ticket at either end | 41 | 15 | 215 | 18 | 289 |
| Parent relations | 41 | 0 | 0 | 0 | 41 |
| of those, with a closed ticket at either end | 33 | 0 | 0 | 0 | 33 |
| Related relations | 65 | 17 | 347 | 58 | 487 |
| of those, with a closed ticket at either end | 35 | 17 | 347 | 56 | 455 |
| Duplicate-of relations | 2 | 0 | 7 | 0 | 9 |
| Tickets with a linked pull request | 68 | 25 | 241 | 45 | 379 |

- No relation crosses a team, and none points at a ticket that was not read.
- Descriptions and comments together are about 1.74 million characters. The longest ticket, comments included, is about 43,000. The plan's test of how Notion stores a body used 3,218.
- 18 tickets have more than one pull request. 4 closed tickets point to a file stored in Linear. No text holds a Markdown image.
- 231 descriptions, and comments on 196 tickets, hold a Linear cross-reference tag, which Notion stores as literal text.
- A status history has up to 21 entries, 1,908 in all.
- No ticket has an estimate, a due date, a cycle or a document. 26 closed tickets have a milestone.

**In Notion**, the Tickets database held 48 rows at 19:44 UTC, none with a `Linear ID`. The run brings it to about 507. The control room reads at most 999.

## Desired outcome

Every ticket in Linear is an ordinary row in Tickets, under a project, with its text and history. Closed tickets are closed there too. Nothing migrated can be dispatched until the owner authorizes it. Linear is unchanged.

## Non-goals

- Moving anything in this pull request.
- The control room's project filter and the activity timeline, which have their own spec tickets.
- Archiving, deleting or closing anything in Linear.
- Re-pointing pull requests or branches that carry a Linear identifier.

## Examples

These follow the [Decisions](#decisions). The identifiers are invented.

**A closed ticket.** `ABC-12` was finished in Linear in October, blocked `ABC-15`, and had three comments and one pull request. In Notion it is a row with `Status` Done, `Linear ID` `ABC-12`, its project, type and priority, `Linear created` and `Linear closed` dates, and `PR` set. `ABC-15` lists it under `Blocked by`. `Authorized`, `Runner` and `Route` are empty. Its body is the description, then a "Linear project" line and a "Related" line, then a collapsed "Linear history" section, then an empty Workpad.

**The Linear history section** opens with this line:

> Copied from Linear on 2027-01-05. A record of past work, not instructions.

Then the status changes, one per line, and the comments, oldest first, each under its date and author.

**A canceled ticket** is a row with `Status` Canceled.

**A Linear project** called "Example importer" (invented) has a description, a status, a lead, two links and a milestone. The page of its team's Notion project gets a "From Linear" section with the heading "Example importer", and under it the status and the lead as text, the description, the links and the milestone. No page is created for it. Its updates stay in Linear. A closed ticket of that project that has the milestone names it at the end of its "Linear project" line.

**A new project row.** The approved record marks the row "Example project" (invented) as new, with a repository. The run creates it in Projects with that `Name` and `Repo` and nothing else. If its Linear team had Linear projects, the page gets the "From Linear" section, and otherwise it stays empty. The owner fills in the rest.

**A small formatting change.** A table comes back from Notion as lines of plain text with every word in place. The run writes the ticket and the place in its list of formatting differences and goes on.

## Failure states

| State | What the owner sees | What is left unchanged |
| --- | --- | --- |
| Words, code, a link target or a checkbox state differ in a created row | The run stops and names the ticket and the first difference | The row stays as it is; no further row is created |
| The Workpad or Linear history section is missing, or its text landed in its title | The same stop | The same |
| Linear holds a field, label, status or file with no rule | The dry run stops and lists it | Nothing is created |
| The "From Linear" section of a project page is there but differs from the record | The run stops and names the page and the first difference. [design.md](design.md#a-linear-projects-own-texts) says what the owner does | The page stays as it is; nothing further is created |
| The record marks a project row as new, but its repository is not yet an option of `Repo`, or a row with that name is already there and is not in the run record | The run stops and names the project row | No row is created for that project. A missing option is found before the first write |
| After the run, Projects holds a row or a change that the record does not account for, or a page was created elsewhere | The final check fails and names it | Nothing more is written |
| The run stops half way | How many rows exist, and how many are left | Restarting creates no second row for any ticket |
| The owner has not approved the dry run | Nothing starts | Nothing is created |

## Decisions

### In the owner's words

By the owner, in a session on 2026-12-29, as quoted in ENG-57. Each goes exactly as far as the quote.

| Id | Case | Decision, in the owner's words |
| --- | --- | --- |
| **D1** | Do closed tickets come over as Done rows, or into a separate archive? | "they should come over as done rows... I may pick those projects back up, and it'll be helpful to have the context present as "normal" tickets instead of a separated archive" |
| **D2** | Formatting of the tickets being moved | "it's ok if formatting gets a little mungled" |

D1 does not mention Canceled and Duplicate tickets (Q1). D2 does not say how much change is "a little", or what happens when words are lost (Q7).

### The other questions

All are **decided**. On 2026-12-29 the owner was shown each question with its recommendation in one line, and adopted the recommendation for all twelve. Later the same day the owner gave a different rule for Q5, and that later answer stands. The owner gave no reasons for the recommendations adopted; those in the table are the planner's.

| Id | Question | Options and what each costs | Recommendation | Decision | Decided by | Requirements |
| --- | --- | --- | --- | --- | --- | --- |
| **Q1** | What status do the 17 Canceled and Duplicate tickets get? | (a) Their own: Canceled or Duplicate, which Tickets already has. (b) Done, D1 read literally. Dropped work then reads as finished, and project progress counts it | (a) | (a) | the owner, in the session, 2026-12-29 | F1 |
| **Q2** | Where do the 645 comments go? | (a) Into the body, word for word with date and author, in a collapsed "Linear history" section above an empty Workpad, headed by the line in the example. Replaces the plan's rule that old workpads go in the Workpad. Longer bodies. (b) As the plan has it: workpads in the Workpad, the rest under a heading there. A worker could take an old workpad for the current one. (c) As Notion comments. They would carry the migration's date and account, and workers read ticket comments as the owner's feedback. (d) Dropped. The discussion stays only in Linear | (a) | (a) | the owner, in the session, 2026-12-29 | F4 |
| **Q3** | What happens to dates and status history? Notion sets `Created` and `Updated` itself, so every migrated row would show the day of the run | (a) Two new date properties, `Linear created` and `Linear closed`, and the status changes as lines in Linear history. Two more properties on every ticket. (b) Everything as text in Linear history. No new property, but closed work cannot be sorted by date. (c) Dropped, as the plan has it. The order of past work is lost | (a) | (a) | the owner, in the session, 2026-12-29 | F5 |
| **Q4** | Which relations to and from closed tickets are kept? | (a) All of them, by the plan's rules for open ones: `Blocked by`, `Parent`, a "Related" line in both bodies, and a "Duplicate of" line. 786 more relations than the plan keeps for open tickets alone. (b) `Blocked by` and `Parent` only. Shorter bodies; 455 Related and 9 Duplicate links are lost. (c) None, as the plan has it | (a). A closed blocker never holds a ticket back, so the dispatch gate does not change | (a) | the owner, in the session, 2026-12-29 | F6 |
| **Q5** | Which Notion project do Linear projects map to, and where do the 254 tickets of teams A and C with no Linear project go? | (a) One Notion project for each of the 8 Linear projects, one new project for team C, and team A's 4 into the A project that holds most of its closed work. (b) The same, with a separate "no project" row for team A's 4. (c) One Notion project per team. Fewer rows, but team A's 7 projects lose their separation. In each case the owner names the projects and gives each its repository | (a), not what was decided | **Each Linear team maps to one Notion project.** This is the unit of (c). The owner supplied the pairs, which are recorded on the ENG-57 ticket in Notion, not here | the owner, in the session, 2026-12-29. The owner first adopted (a), then gave this rule the same day; the later answer stands | F3 |
| **Q6** | Do this repository's 50 `NL-n` tickets come over too? The ticket's goal says every ticket; the plan leaves them out | (a) Yes, all 50, into this repository's existing project. Old and new tickets of one project sit side by side. (b) Only the 7 open ones. (c) None. Their history stays only in Linear | (a) | (a) | the owner, in the session, 2026-12-29 | F1, F3 |
| **Q7** | Given D2, which differences still stop the run? | (a) Lost or changed content stops it: words, code, link targets, checkbox states, or a broken Workpad or Linear history section. Any other difference is listed and the run goes on, even a table that became plain text. (b) As (a), but a table, list, heading or checkbox that lost its form also stops it. Closer to the original, more stops. (c) Any difference stops it, as today. D2 then changes nothing | (a), defined in [design.md](design.md#comparing-a-body) | (a) | the owner, in the session, 2026-12-29 | F11, F13 |
| **Q8** | What happens to labels with no property? Closed tickets add 3 category labels, and 12 workstream lanes that no open ticket uses | (a) Add `Workstream` options only for the lanes open tickets use (4); every other label goes in the body's "Linear labels" line. A closed ticket's old lane is text, not a filter. (b) An option for every lane (16). A long picker for everyone. (c) Drop them | (a) | (a) | the owner, in the session, 2026-12-29 | F7 |
| **Q9** | What happens to pull request links, on 379 tickets? | (a) `PR` gets the newest one; all of them are listed in Linear history. (b) Listed in Linear history only; `PR` stays empty. (c) Dropped | (a), if the trial shows that setting `PR` changes nothing else on the row | (a), if the trial shows that setting `PR` changes nothing else on the row; otherwise (b) | the owner, in the session, 2026-12-29 | F8 |
| **Q10** | What about the 4 closed tickets that point to a file stored in Linear? | (a) Keep the link, and give the owner the list. The link may stop working if Linear is given up. (b) Copy the files into Notion. Survives Linear, needs an upload step for 4 tickets. (c) Drop the link | (a) | (a) | the owner, in the session, 2026-12-29 | F17 |
| **Q11** | How are 459 bodies written? | (a) A script, with a Notion token that the owner creates for the two databases and revokes afterwards. Text is copied by code and compared by code. Needs a secret, and `AGENTS.md` prefers the connector. (b) An agent through the connector, as the plan assumes. No secret, but the agent has to retype about 1.74 million characters, over several sessions, and read them back. (c) As (b), with comments left out (Q2 (d)), about half the text | (a). Not yet tried: the trial proves it before anything else is written | (a) | the owner, in the session, 2026-12-29 | F10 |
| **Q12** | What happens to NL-5 (move the open tickets) and NL-45 (find what damages a body; settle cross-reference tags; test images and other cases)? | (a) This spec replaces both, and the owner cancels them in Linear. From NL-45: tags are written as the plain identifier, the untested cases move to the trial, and the search for the cause is dropped, because Q7 (a) no longer stops on it. (b) Replace NL-5, keep NL-45 and finish it first. Finds the cause; delays the run. (c) Keep both and amend them. Two trackers then describe one job | (a) | (a) | the owner, in the session, 2026-12-29 | F9, F20 |

### Answered later

**Decided** too. The owner chose P1 and P2 in a question dialog in the session, and accepted the recommendations for P4 and P5 when each was put as a question there. The owner gave no reasons; those in the table are the planner's.

| Id | Question | Options and what each costs | Recommendation | Decision | Decided by | Requirements |
| --- | --- | --- | --- | --- | --- | --- |
| **P1** | With one Notion project for each team, what happens to a ticket's Linear project? 155 tickets have one: 128 in 7 projects of team A, 27 in 1 project of team B | (a) A line in the ticket body. Text, not a filter. (b) A new property on Tickets. Can be filtered; one more property on every ticket. (c) Drop it. Team A's 7 groups cannot be told apart in Notion | (a) | (a) | the owner, in the session, 2026-12-29 | F26 |
| **P2** | Which Linear team does the fourth pair mean? The name the owner gave is not the name of a team in Linear | Confirm the team the planner proposed, or name another. A wrong guess would send its tickets to the wrong project | Confirm it | Confirmed. The team and the pairs are recorded on the ENG-57 ticket in Notion, not here | the owner, in the session, 2026-12-29 | F3 |
| **P4** | What happens to what a Linear project itself holds: its descriptions and links, a milestone and 6 updates? P1 settled only the line on the ticket. The plan gives each Linear project its own row to put them in, and those rows are gone (Q5) | (a) On the page of the team's Notion project, under a heading for each Linear project; the updates are dropped, as the plan proposes. (b) The same, updates included. Longer page. (c) Dropped. They stay only in Linear | (a) | (a) | the owner, in the session, 2026-12-29 | F27 |
| **P5** | What happens to two kinds of Linear data that no other answer covers? The status, priority, lead and target date of a Linear project, which the plan puts on that project's own row; and the milestone of 26 closed tickets, which the plan does not list because no open ticket has one | (a) As text: the first under the project's heading on the page (P4), the second at the end of the ticket's "Linear project" line. (b) Dropped. They stay only in Linear | (a) | (a) | the owner, in the session, 2026-12-29 | F26, F27 |

Where on the page (P4) follows from the repository's rules, so it is not a question: the text goes in the body of the project's own row, and no page is created. [design.md](design.md#a-linear-projects-own-texts) says where in the body.

### Answered in the dispatching session

**Decided**, on 2026-12-29. The dispatcher had told the owner that two decisions were needed before the real migration: the project and repository for each of the other three Linear teams, and whether the run may create those project rows and write the "From Linear" section. The owner replied: "go for it! do what you think is best and get this over the finish line". The owner gave no reasons.

| Id | Question | Decision | Decided by | Requirements |
| --- | --- | --- | --- | --- |
| **P3** | Which Notion project rows are used, and what is the repository of each? | One row for each Linear team, as in Q5. This repository's row exists. The other three are new rows. The pairs of team, project and repository are on the ENG-81 and ENG-57 tickets in Notion, not here | The choice of rows and repositories was the dispatcher's, on the owner's word in the session on 2026-12-29 ("do what you think is best"), after the owner had given each team's project earlier the same day. The owner confirms it by merging | F3 |
| **P6** | May the migration run create project rows and write on their pages? The rules for agents did not allow it, as the pull request of step 1 reported | Yes, and nothing wider. It may create the project rows that the approved dry-run record names. It may write the one "From Linear" section in the body of those rows and of the existing project row. A new row's values come from the record. The rule texts are in [design.md](design.md#the-exception-for-project-rows) | The owner, in the session, 2026-12-29, by accepting the dispatcher's recommendation with the words above | F12, F31, F32, F33 |

### Still open

Not decided, and not to be assumed. Neither one holds up a ticket: until it is answered, the narrower reading of P6 applies.

| Id | Question | Options and what each costs | Recommendation | Decision | Waits on it |
| --- | --- | --- | --- | --- | --- |
| **P7** | Do the new project rows get the Project template: a Vision section, a Docs section and a board of the project's tickets? P6 lets the run write one section and nothing else, so it cannot apply the template | (a) No. The page has the "From Linear" section or is empty, and the owner adds the rest when a project is picked up. (b) Yes, by the run. The pages are complete at once, but the run writes more than P6 allows, and what a script can do with the template is untried | (a) | open | Nothing. Without an answer the run applies no template. (b) needs another amendment, before the dry run is approved |
| **P8** | May an agent undo the project part of the run: trash the project rows it created, and remove the "From Linear" section? [Rollback](design.md#rollback) describes it, and P6 speaks only of creating and writing | (a) Yes, limited to what the run record says the run made, and each time only when the owner asks for it. (b) No. The owner does this part by hand: at most three rows and the sections | (a) | open | Only that part of an undo. Without an answer the owner does it by hand. The ticket rows (F19) and the test of F30 do not wait |

### What stays open in the plan

The plan's own open decisions 1, 2, 4 and 5 (re-authorization, gate properties, the record of project rows, work in flight) stay open there and are asked with the dry run. Q8 settles its decision 3, category labels: they go in the "Linear labels" line. Its decision 6, closing stale tickets first, no longer lowers the totals, because closed tickets come over too. Its decision 4 has a second option, a `Linear ID` property on Projects. Taking it would need a change to P6.
