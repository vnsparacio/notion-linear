# Migration plan: Linear to Notion

How every Linear ticket moves to Notion, closed ones included: what moves, how each value maps, and what has no home. **The run was made on 2026-12-30 (UTC): all 459 tickets are in Notion.** The script's own closing check failed on a fault of its own, so the result rests on separate checks, and the owner accepted it: see [Result of the run](#result-of-the-run). Apart from that section and [Still to come from the owner](#still-to-come-from-the-owner), this document is the plan as the run followed it: where it says what will happen in the run, that is what was planned.

- **Source of the rules.** The owner's answers are in [ENG-57](../specs/ENG-57/spec.md#decisions) and in [D23](decisions.md#d23-every-linear-ticket-moves-to-notion-closed-ones-included). This plan is what the run follows. The checks named here, such as F10, are in [the spec's checks](../specs/ENG-57/checks.md).
- **Scope:** every ticket of the four Linear teams, whatever its status: open, Done, Canceled and Duplicate. That includes team D, this repository's own `NL-n` tracker.
- **Teams** are called A, B, C and D. Which Notion project each one goes to is recorded on the ENG-57 ticket in Notion, not in this repository.
- **Counts are a baseline**, read from Linear on 2026-12-29 between 19:43 and 19:46 UTC, unless a table says otherwise. Tickets will change before the run, so the [dry run](#dry-run) counts again and the owner approves its numbers, not these.
- **Open** means status type triage, backlog, unstarted or started. **Closed** means completed, canceled or duplicate.
- **Gate properties:** the run never sets `Authorized`, `Runner`, `Route` or `Assignee`, and never uses Ready for Agent. Nothing it creates can be dispatched until the owner [authorizes it](#re-authorization-list).
- **Linear is only read.** The run changes, comments on and closes nothing there.

## Still to come from the owner

| What | Needed before |
|---|---|
| Delete the token's file. The token itself is revoked: on 2026-12-30 at 18:43 UTC the script confirmed that Notion refuses it ([The token](#the-token)) | The end of the work |
| Work through the [re-authorization list](#re-authorization-list): 10 tickets | Any agent works on one of them |
| Fill in the 3 new project rows, which hold only `Name`, `Repo` and the default `Status` | No deadline |

## Summary

| | A | B | C | D | Total |
|---|---|---|---|---|---|
| Tickets | 132 | 27 | 250 | 50 | **459** |
| Open | 59 | 3 | 0 | 7 | 69 |
| Closed: Done | 68 | 24 | 239 | 42 | 373 |
| Closed: Canceled | 3 | 0 | 4 | 1 | 8 |
| Closed: Duplicate | 2 | 0 | 7 | 0 | 9 |
| Linear projects | 7 | 1 | 0 | 0 | 8 |
| Tickets in no Linear project | 4 | 0 | 250 | 50 | 304 |
| Comments, replies included | 82 | 48 | 429 | 86 | 645 |
| Blocked-by relations | 57 | 15 | 215 | 19 | 306 |
| Parent relations | 41 | 0 | 0 | 0 | 41 |
| Related relations | 65 | 17 | 347 | 58 | 487 |
| Duplicate-of relations | 2 | 0 | 7 | 0 | 9 |
| Tickets with a linked pull request | 68 | 25 | 241 | 45 | 379 |

- No relation crosses a team, and none points at a ticket that was not read.
- Archived and deleted tickets were asked for too. There were none.
- Descriptions and comments together are about 1.74 million characters. The longest ticket, comments included, is about 43,000.

## Statuses

Every workflow status the four teams define. A closed ticket is mapped by its status type, so a renamed status still maps.

| Linear status | Notion `Status` | A | B | C | D |
|---|---|---|---|---|---|
| Triage | Triage | 0 | - | - | - |
| Watch | Watch | 4 | - | - | - |
| Backlog | Backlog | 42 | 2 | 0 | 4 |
| Todo | Backlog (no equivalent) | 0 | 0 | 0 | 0 |
| Ready for Agent | Backlog; on the [re-authorization list](#re-authorization-list) | 1 | 0 | 0 | 0 |
| In Progress | In Progress | 2 | 0 | 0 | 2 |
| Rework | Rework | 0 | 0 | 0 | 0 |
| In Review | In Review | - | 1 | 0 | 1 |
| Human Review | In Review | 10 | - | - | - |
| Merging | Merging | 0 | - | - | - |
| Done (completed) | Done | 68 | 24 | 239 | 42 |
| Canceled (canceled) | Canceled | 3 | 0 | 4 | 1 |
| Duplicate (duplicate) | Duplicate | 2 | 0 | 7 | 0 |

A dash means the team does not have that status. The split of the open tickets is from 2026-12-28 for teams A and B, and from 2026-12-29 at 21:00 UTC for team D. Both add up to the totals above.

Agents are otherwise barred from setting Done, Canceled and Duplicate. The run's exceptions are in [AGENTS.md](../AGENTS.md#workflow-rules): one for this table and one for [project rows](#projects). They cover nothing else. In this repository both exceptions ended after the run ([D27](decisions.md#d27-linear-stays-as-a-read-only-archive-and-the-migration-runs-exceptions-end)): what agents may do in another workspace is set by that workspace's own rules. The script reads the table from its config, so `build` compares the two: it refuses, and names the status, if the config has another target, a status that is not here, or lacks one that is. It never takes Ready for Agent as a target, whatever the table says.

## Projects

**One Notion project for each Linear team**, four in all. Every ticket goes to its team's project, whether or not it is in a Linear project. This repository's project exists, and the other three are new rows. The run creates the rows that the approved record marks as new, with the `Name` and `Repo` in the record and no other value. Notion sets `Status` to its default, and the owner sets the rest. The names and repositories are on the ENG-57 ticket in Notion.

A Linear project does not become a row. It is kept as text in two places:

- **On each of its tickets**, as the ["Linear project" line](#the-ticket-body). 155 tickets have one: 128 in the 7 projects of team A, 27 in the 1 of team B.
- **On the page of the team's Notion project**, in a "From Linear" section.

### The "From Linear" section

It is one collapsed section in the body of the project row's page, at the end. No page is created for a Linear project, and the rest of the page is not touched. A team with no Linear project gets no section.

It opens with the same ["Copied from Linear" line](#the-linear-history-section) as a ticket's history. Then comes one heading for each Linear project of the team, with its name, and under it what exists of:

| Linear project field | In the section |
|---|---|
| Status, priority, lead, target date | One labelled line each, as text. The Notion project's own `Status`, `Priority`, `Lead` and `Target date` are not set from them |
| Short description, long description | As text, in that order |
| Links | A list |
| Start date | A "Start date" line, as text |
| Milestones | Name, description and date. The status of a milestone is dropped |
| Creator, members, color, icon, health, and the dates it was created, updated and started | Dropped |
| Project updates | Dropped: 6 updates stay in Linear, and the dry run lists them as dropped |

A field that is empty in Linear has no line. [Projects, in the run](#order-of-operations) says how the section is written and checked.

## Labels

Lane and execution-system label names are generalized. Three rules:

1. A label that maps to a property the run writes goes there.
2. **Every other label goes in the ["Linear labels" line](#the-ticket-body)** of the ticket body, so none is lost.
3. A label that belongs to a mapped group below but has no value there, such as a new `source:` label, stops the dry run.

| Labels | Goes to |
|---|---|
| Feature, Bug, Improvement | `Type`, same value |
| source: human, Product Scout, Repo Steward, Observability Steward | `Source`, same value |
| Workstream lanes that open tickets use (4) | `Workstream`, one option each. The owner adds the options before the run |
| Workstream lanes that only closed tickets use (12) | "Linear labels" line |
| Category labels: reliability, security, tech-debt, architecture, documentation, agent-quality, research and product-discovery, and 3 more that only closed tickets have | "Linear labels" line |
| Gate labels: the agent-system, route and owner-only execution labels | "Linear labels" line. On an open ticket they also give the suggested `Route` and `Runner` in the dry run's output. The run writes neither, and leaves `Authorized` unticked |

Suggested values, for the owner to apply: `agent-standard` and `agent-deep` suggest `Runner` Codex and `Route` standard or deep; a `route:` label suggests its own route; an agent label suggests its own runner; the owner-only execution label suggests `Runner` Codex.

Where no label gives `Type`, `Source` or `Workstream`, the property stays empty.

## Other ticket fields

| Linear field | Notion |
|---|---|
| Title | `Title` |
| Identifier | `Linear ID`. `Ticket ID` is assigned by Notion |
| Team | The [project](#projects) |
| Description | Ticket body |
| Priority Urgent, High, Medium, Low | `Priority`, same value |
| No priority | Left empty |
| Created date | `Linear created` |
| The date it was completed, canceled or marked a duplicate | `Linear closed`, on closed tickets only |
| Status changes (1,908) | One line each in the [Linear history section](#the-linear-history-section) |
| Comments and replies | The Linear history section |
| Linked pull requests | `PR` holds the newest, and the Linear history section lists all of them. 18 tickets have more than one. Setting `PR` changed nothing else on the row in the [trial](#the-trial), so the run sets it |
| Another link attached to a ticket, such as a repository | Listed after the pull requests |
| Milestone (26 closed tickets) | The end of the "Linear project" line |
| A file stored in Linear (4 closed tickets) | The link is kept where it is, and the ticket is on a list for the owner. The link may stop working if Linear is given up |
| Assignee | Dropped: agents never assign tickets to a person (see [architecture](architecture.md#why-this-does-not-clutter)) |
| The date it was added to its Linear project | Dropped |
| Creator, last-updated date | Dropped. Notion sets `Created` and `Updated` to the day of the run |
| Estimate, due date, cycle, document | None in use. One that appears later has no rule, so it stops the dry run |

`Risk` has no Linear source and stays empty. Reactions and subscribers were not checked and are proposed dropped.

## The ticket body

In this order:

1. The description.
2. Up to four lines, each only if the ticket has something for it:
   - `Linear labels: tech-debt, research`
   - `Linear project: Example importer`, or with a milestone `Linear project: Example importer; milestone: First release`
   - `Duplicate of: ABC-12`
   - `Related: ABC-12, ABC-34`
3. The collapsed "Linear history" section.
4. The collapsed "Workpad" section, empty.

**"Related" and "Duplicate of"** name other tickets by their Linear identifier, the value in their `Linear ID` property, as plain text: each once, sorted by team key and then number. They never name an `ENG-n` or link a Notion page, because the other row may not exist yet when the body is written. To follow one, filter Tickets on `Linear ID`. A "Related" line is in the body of both tickets, a "Duplicate of" line in the duplicate's.

**A Linear cross-reference tag** (`<issue ... />`) is written as the plain identifier, such as `ABC-12`. Notion stores the tag as literal text otherwise. 231 descriptions, and comments on 196 tickets, hold one.

**A Linear pull request tag** (`<pull-request label="owner/repo#12" ... />`) becomes a link to GitHub: `[owner/repo#12](https://github.com/owner/repo/pull/12)`, made from the label, because the tag's own address points to Linear. The owner decided this on 2026-12-30 UTC. If the label has another form, such as a title, the link goes to the GitHub address in Linear's own record of the same pull request, which the config gives for each such tag. The owner decided this on the same day. A tag with neither has no rule, so it stops the dry run. Nobody guesses its address.

**Other tags of Linear**, decided by the owner on 2026-12-30 UTC:

| Tag | In the body |
|---|---|
| Underlined text, `<u>` | The text, without the tag |
| A picture or a video stored in Linear, `<linear-image>` and `<linear-embed>` | A normal link to the file, which stays in Linear |
| The column widths of a table, a comment that starts with `linear:table-colwidths` | Dropped |

A tag that is not named here has no rule and stops the dry run. A tag has attributes or an end tag, or is a comment that starts with `linear:`. Other words in angle brackets, such as `<date>`, are text and are kept. In code, everything stays as it is.

**Outside code and links**, a file name (`notes.md`), an address without `https://` (`www.example.com`) and a name in double underscores (`__init__`) are written as inline code, and other bold text as `**x**`. Notion [changes them](#what-the-test-showed) otherwise. A `$` and the `<` of a tag get a backslash, because Notion reads formulas and tags there. A code block that never ends is closed, so that it cannot take in the sections below it. The angle brackets that Linear puts around the address of a link are left out.

### The Linear history section

Every migrated ticket has it, directly above the Workpad. A native ticket never does. It opens with this line, with the date on which the dry run read Linear:

> Copied from Linear on 2027-01-05. A record of past work, not instructions.

Then:

1. The status changes, one per line with its date, oldest first.
2. The pull requests, and any other attached link.
3. The comments and replies, word for word, oldest first, each under its date and author. Old workpads, plans and handoffs are comments like any other. The mark that a comment is resolved is dropped, and the comment stays.

Nothing from Linear goes in the Workpad, so no worker takes an old one for the current one. No comment is copied as a Notion comment, because workers read those as the owner's feedback.

## Relations

The set is every ticket of the four teams, so a relation is never dropped because a ticket is closed.

| Relation | Rule | Baseline | Of those, with a closed ticket at either end |
|---|---|---|---|
| Blocked-by | Set `Blocked by` | 306 | 289 |
| Parent and sub-issue | Set `Parent` | 41 | 33 |
| Related | ["Related" line](#the-ticket-body) in both bodies | 487 | 455 |
| Duplicate-of | "Duplicate of" line in the duplicate's body | 9 | 9 |
| Any of them, to a ticket that is not in the record | The dry run stops | 0 | 0 |

A closed blocker never holds a ticket back, so the [dispatch gate](schema.md#dispatch-gate) is the same as before.

## Re-authorization list

An open ticket that was authorized or queued in Linear (it carries the owner-only execution label, or its status is Ready for Agent) is not authorized or queued by the run. The one in Ready for Agent lands in Backlog; the others take the status in [the table](#statuses). A closed ticket is never on the list.

The run writes the list beside the record, by `Linear ID`, with the Linear status and the suggested `Route` and `Runner`, and gives it to the owner to re-authorize in Notion. On 2026-12-28 it had 10 tickets, all in team A: the 10 with the owner-only execution label, which include the 1 in Ready for Agent. Team D was not counted then.

## How the run writes

**A script does it**, with a Notion token that the owner creates for this work and revokes afterwards. Text is copied by code and compared by code; an agent would have to retype 1.74 million characters. The [trial](#the-trial) showed that this works.

The script is `scripts/migrate-linear.mjs`; its header lists the commands. It writes bodies with Notion's Markdown endpoints. Its command `run` refuses to start until the owner has approved the record ([below](#approving-the-record)).

What belongs only to this migration is not in the code: the teams with their projects and repositories, the table of statuses, what each label becomes, the baseline, and the owner's answers for data with no rule. It is in the part `migration` of the git-ignored `config/notion.local.json`. A made-up example of its form is `scripts/test/fixtures/notion-migration/config.json`.

### The record

The dry run saves one entry per ticket and per Notion project, with the full body. It is the only source the run writes from. It is kept in a git-ignored folder that is not inside the worktree that made it, such as `.scratch/` in the main checkout, and its checksum is noted when it is made. For the run, that is the checksum of the record the owner approved (F25).

The record, the run record and all output that names a ticket hold identifiers, names and repositories. They never go in a commit or a pull request. Keep them until the run is verified: a restart and undo both read them.

### Approving the record

Only the owner approves, after reading the report that the dry run writes beside the record. The owner runs this in a terminal window of their own, with the path and checksum that the dry run printed:

```bash
node scripts/migrate-linear.mjs approve --record <record> --checksum <checksum>
```

It asks for the first 8 characters of the checksum, and then writes the approval beside the record. It works only at a terminal. No agent runs it or writes that file. The approval holds for that one record: another checksum, a record with something that has no rule, or a change of the code that builds a record makes it worth nothing, and the dry run is made again. That code is compared by the content of its files, `source.mjs`, `record.mjs` and `body.mjs` in `scripts/migration/`, and not by the commit, so merging them unchanged keeps the approval.

### The token

- **It reaches Tickets and Projects and what is inside them, nothing else.** The owner reads this on the token's access settings. Before the first write of the trial, and again before the first write of the run, the script lists what the token can reach and refuses to write if anything else is there (F21).
- **Only the script reads the file.** Its only token input is the path of the file. It takes no value as an argument, from the environment or from a pipe, and prints the token nowhere (F22, F28). No agent opens the file or handles the value.
- **The session records are searched** for the token before each step is handed over, and again before it is revoked (F29).
- **It is revoked when the work ends**, after the run or at whatever earlier step it stops. The owner revokes it, the script confirms that Notion refuses it, and then the owner deletes the file (F23). If anything shows that the token was exposed, the work stops and the owner revokes it at once.

The file is `.scratch/notion-migration-token` in the main checkout, which git ignores. Only its owner may read it (`chmod 600`), and the script refuses it otherwise.

The first and the third point have a limit each. Notion says that its search is not a complete inventory, so the script's list can miss something, and the owner's reading of the access settings is the other half of F21. The search for the token does not see a command that reaches the file without naming it, such as one with a wildcard. It lists what agents ran, not a command that the owner typed into a session. It does look for the token itself in every line.

The reasons are in [the design](../specs/ENG-57/design.md#the-token).

## The trial

It comes before the dry run. The script creates throwaway rows the way the run will, reads each back and compares it. The cases (F10):

- the longest ticket;
- a table, with column alignment;
- images;
- a quote of several lines;
- a numbered list inside a bullet;
- double-backtick code directly before a checkbox;
- `__init__` in inline code;
- `PR` set, to see whether anything else on the row changes.

It also proves a stopped and restarted run (F14), the record read from another worktree (F25) and undo (F19). What Notion returned for each case is recorded below. The rows are created in Backlog, because the exception for other statuses is the run's only. They are never authorized, and end in the trash.

**Result, 2026-12-30:** passed. Four rows were created, each came back whole, and all are in the trash. They were made from the fixture `scripts/test/fixtures/notion-migration/trial-source.json`, with real pull requests in `PR`, and the longest ticket read from Linear.

| Case | What Notion returned |
|---|---|
| The longest ticket: 42,988 characters in Linear, 45,132 as a recorded body | All of it, with no difference in content or formatting |
| A table with column alignment | Every cell. The alignment is gone: the separator row comes back as `\| --- \|`. This is a formatting difference, and the only one of the trial |
| Images | Both, with the same text and address |
| A quote of several lines | One quote, its lines joined by `<br />` |
| A numbered list inside a bullet | The same list, at the same level |
| Double-backtick code directly before a checkbox | A checkbox, with its state. The damage that [the earlier test](#what-the-test-showed) saw did not occur |
| `__init__` in inline code | The same, as `<code>__init__</code>` |
| `PR` set | Nothing else on the row changed, checked through the connector too, about two minutes later. `GitHub Pull Requests` stayed empty and `Status` stayed Backlog, for an open pull request and for a merged one. No comment appeared on either |

- **Stopped and restarted (F14):** the script was killed after two rows. The restart found those two, created the other two and set the relations. A third start created nothing. No `Linear ID` was there twice. No project row was involved: that half of F14 waits for step 3.
- **The record (F25):** made from a temporary worktree, which was then removed. The trial started from another one, and the checksum was the one noted.
- **Undo (F19):** the four rows went to the trash, and no row in Tickets has a `Linear ID`. The rows without one were not touched.
- **Dates:** Notion keeps `Linear created` and `Linear closed` to the minute. The comparison allows for that.
- **Not covered by the trial:** Linear also writes a tag for a pull request, `<pull-request ... />`. 270 tickets hold one, and the longest ticket came over with 29 of them as literal text. The rule for it came afterwards ([The ticket body](#the-ticket-body)).

## Dry run

The dry run makes no write call to either tracker.

1. Read every ticket and project of the four teams from Linear, closed, archived and deleted ones asked for as well. These are the fresh counts. Note each ticket's last-updated time, to show later that nothing in Linear changed. An agent reads them through the connector with the selection that `fields` prints, 50 tickets at a time, and saves each answer as it comes. `source` makes one file from these pages, and stops if a page, a field or a part of a list is missing.
2. Apply the rules above with `build`, and save [the record](#the-record): one entry per ticket, with its properties and full body, and one per Notion project, with its "From Linear" section. List every line of text the rules changed, for the owner to check.
3. Write a report beside the record, with the records one line each. A project line has the Linear team, `Name`, `Repo` and whether the row exists. A ticket line has `Linear ID`, the Notion project, `Status`, `Priority`, `Type`, `Workstream`, `Source`, `Linear created`, `Linear closed`, `PR`, its relations and, for an open ticket, the suggested `Route` and `Runner`, marked as for the owner to set.
4. In the same report, give the re-authorization list, the tickets that point to a file stored in Linear, and what is dropped, project updates included. Then the totals per team, status, label, relation, Linear project and milestone, each with the baseline, the fresh count and the difference, changed ones first.
5. Stop, list everything that caused it, and create nothing, if:
   - a status, priority, label, relation, file or other field in use has no rule in this plan;
   - a ticket has two labels for one property, or a text that breaks the sections of the body;
   - a Linear team has no Notion project, or a project has no `owner/name`;
   - a relation points at a ticket that is not in the record; or
   - the record does not add up to the fresh counts: one entry per ticket, and every relation, comment and label in its place. This catches a mistake in building the record and is no message about the data, so it ends `build` at once, with no report. It does not catch a wrong filter in the query: that shows only as a difference from the baseline.

   The report still counts all the rest, but the record cannot be approved. The owner settles the cause, by adding the rule or value or by changing the ticket in Linear, and the dry run starts again. An answer goes in `noRule` of the config, and as a rule in this plan.
6. A total that differs from the baseline is not a stop. The owner reads the differences and either approves the output, which makes the fresh counts the ones the run is checked against, or asks for a change and a new dry run.

### Result of the dry run

**2026-12-30:** the whole of Linear was read and the record was built. Nothing was created. The first dry run stopped, as step 5 asks: 228 places held data with no rule. The owner settled all of them [the same day](#what-had-no-rule), and `build` made a new record from the same read of Linear. **It has no open question.** The owner approved it the same day, before the run.

Linear was read on 2026-12-30 between 03:38 and 03:41 UTC. Every total equals the baseline, except that two open tickets of team D were canceled since ([NL-5 and NL-45](#what-this-replaces)). Linear's own lists, asked for by status type, end at the same numbers. There were no archived and no deleted tickets.

| | A | B | C | D | Total | Baseline |
|---|---|---|---|---|---|---|
| Rows the run would create in Tickets | 132 | 27 | 250 | 50 | **459** | 459 |
| `Status` Done | 68 | 24 | 239 | 42 | 373 | 373 |
| `Status` Canceled | 3 | 0 | 4 | 3 | 10 | 8 |
| `Status` Duplicate | 2 | 0 | 7 | 0 | 9 | 9 |
| `Status` Backlog | 43 | 2 | 0 | 2 | 47 | 49 |
| `Status` Watch | 4 | 0 | 0 | 0 | 4 | 4 |
| `Status` In Progress | 2 | 0 | 0 | 2 | 4 | 4 |
| `Status` In Review | 10 | 1 | 0 | 1 | 12 | 12 |
| Comments, replies included | 82 | 48 | 429 | 86 | 645 | 645 |
| Blocked-by relations | 57 | 15 | 215 | 19 | 306 | 306 |
| Parent relations | 41 | 0 | 0 | 0 | 41 | 41 |
| Related relations | 65 | 17 | 347 | 58 | 487 | 487 |
| Duplicate-of relations | 2 | 0 | 7 | 0 | 9 | 9 |
| Tickets with a linked pull request | 68 | 25 | 241 | 45 | 379 | 379 |
| Tickets with a file stored in Linear | 3 | 0 | 1 | 0 | 4 | 4 |

- **Project rows:** 3 new, 1 existing. 2 of the new ones get a "From Linear" section.
- **Workstream lanes:** open tickets use 3, not 4, because the fourth was only on the two canceled tickets.
- **Re-authorization list:** 10 tickets, all in team A.
- **Longest body:** 41,420 characters.
- **Time for the run:** about 35 to 50 minutes. This is worked out from the trial, where a start that checked two rows, created two and set two relations took 19 seconds in all. Notion can slow it down. A run that is stopped half way can be started again. The run itself took [about 16 minutes](#result-of-the-run).

#### What had no rule

The owner's answers, given on 2026-12-30 UTC. Each is also a rule in its section above.

| Data | Places | Answer |
|---|---|---|
| The date a ticket was added to its Linear project | 155 tickets | Drop |
| A comment marked as resolved | 1 ticket | Drop the mark. The comment is kept |
| Start date of a Linear project | 1 project | Keep, as a "Start date" line in the "From Linear" section |
| Creator, members, color, icon, health, and the dates created, updated and started of a Linear project | 43 places in 8 projects | Drop |
| The status of a milestone | 1 milestone | Drop |
| A tag for underlined text, `<u>` | 18, in 4 tickets | Keep the text, drop the tag |
| A tag for a picture or a video stored in Linear | 5, in 3 tickets | A normal link to the file, which stays in Linear |
| A comment that holds the column widths of a table | 1 ticket | Drop |
| A pull request tag whose label is a title | 3 tickets | A link to the address that Linear's own record of that pull request has |

## Order of operations

The trial and the dry run come first. The run starts only when the owner has approved the dry run, and works from the approved record. A stopped run starts again at step 1 with the same record: it does not repeat the dry run or build the bodies again. The numbers in brackets are the baseline; the approved record decides.

1. **Prepare.** Dispatchers for both trackers are stopped, and nobody edits the source tickets until step 5 is done. Confirm that `Linear ID`, `Linear created`, `Linear closed` and the `Repo` and `Workstream` options are there. Check the record's checksum and [the token's reach](#the-token). If an option that the record uses is missing, stop: the run adds none. With `unchanged`, compare a new read of Linear with the record. Then save the rows of Projects with their pages, and the list of what the token reaches, beside the record. A restart keeps the first copy (F31).
2. **Projects.** Use the row that the record names as existing. For a row that the record marks as new, look the Linear team up in the run record, and skip it if a row is recorded. If it is not recorded but a query of Projects filtered on `Name` finds a row, stop and ask the owner: a stopped run may have created it. Otherwise create the row with the `Name` and `Repo` in the record and no page template, read it back, compare it and record its page at once. Then, for a team with Linear projects, look for the ["From Linear" section](#the-from-linear-section) on the page:
   - **Not there:** write it from the record, read it back and compare it.
   - **There, with no content difference from the record:** go on.
   - **There, and different:** stop, and name the page and the first difference. The run never overwrites or removes text on the page. The owner deletes the whole section by hand, first moving anything worth keeping to another part of the page, and starts the run again.
3. **Tickets** (459), one at a time: create, read back, compare, and only then the next. Each is created with its properties and complete body in one go. Before each create, query Tickets for the `Linear ID`:
   - **No match:** create the row, fetch it and compare its properties, body and project with the record. Notion can damage a body [without reporting an error](#what-the-test-showed), so a create that succeeded proves nothing.
   - **One match:** fetch it and compare it in the same way, leaving out `Parent`, `Blocked by` and their reverse properties, which step 4 may already have set. If it agrees, skip it.
   - **More than one match:** stop and report it. The run does not pick one or delete any.

   A property or project that differs, or a [content difference](#comparing-a-body) in the body, stops the run, which names the ticket and the first difference. The row stays as it is, and the owner corrects it, or moves it to the trash and names the ticket for the restart: `run ... --again <Linear ID>`. Only a named ticket is created again, and its new page takes the place of the old one in the run record. Any other row that the run made and that is in the trash stops the run. So does a name that is not in the record, or whose row is not in the trash, before the first write. The owner decided this on 2026-12-30 UTC. A formatting difference goes on the formatting list, and the run goes on.
4. **Relations.** Only now that every row exists: set `Parent` (41) and `Blocked by` (306) from the record, and read them back. Setting them again after a restart changes nothing.
5. **Verify.** Compare the counts per team, project, status and label with the approved dry run, and the set of `Linear ID` values with Linear. Compare Projects, its pages and what the token reaches with the copy saved in step 1. Anything new or changed that the record does not account for fails the check (F31). A new page of Notion's GitHub connection, one for each new pull request, is the exception: the script lists it apart. From API version 2026-12-01 a query returns only titles, so the script names each property it reads from one. Compare a sample of rows with the tickets in Linear: that finds a mistake in the record itself. Read Linear again and compare each last-updated time with the dry run's. Give the owner the re-authorization list, the formatting list and the file list.
6. **Revoke the token**, as in [The token](#the-token).

## Result of the run

**2026-12-30 (UTC): 459 of 459 tickets are in Notion, with all 347 relations. The script's closing check failed. The owner accepted the move that day, knowing of both failures below.**

| | A | B | C | D | Total | Approved record |
|---|---|---|---|---|---|---|
| Rows in Tickets | 132 | 27 | 250 | 50 | **459** | 459 |
| `Status` Done | 68 | 24 | 239 | 42 | 373 | 373 |
| `Status` Canceled | 3 | 0 | 4 | 3 | 10 | 10 |
| `Status` Duplicate | 2 | 0 | 7 | 0 | 9 | 9 |
| `Status` Backlog | 43 | 2 | 0 | 2 | 47 | 47 |
| `Status` Watch | 4 | 0 | 0 | 0 | 4 | 4 |
| `Status` In Progress | 2 | 0 | 0 | 2 | 4 | 4 |
| `Status` In Review | 10 | 1 | 0 | 1 | 12 | 12 |
| `Blocked by` relations | 57 | 15 | 215 | 19 | 306 | 306 |
| `Parent` relations | 41 | 0 | 0 | 0 | 41 | 41 |
| Rows with `PR` set | 68 | 25 | 241 | 45 | 379 | 379 |

- **Project rows:** 3 created, 1 used as it was. 2 of the new ones got a "From Linear" section.
- **Gate properties:** `Authorized`, `Runner`, `Route` and `Assignee` are empty on all 459, and none is in Ready for Agent.
- **Work in flight:** 16 tickets came over as In Progress or In Review, with `Branch` empty.
- **Formatting list:** 7 differences on 6 tickets. No difference in content.
- **Linear:** the same 459 tickets with the same last-updated times before and after.
- **Time:** about 16 minutes in two starts, about 4 and about 11.5.

**The run stopped once, at 167 rows.** Notion had returned one link in two parts, and the comparison took that for changed content. Pull request 110 corrected the comparison while the run was stopped, which "[Do not widen the rule during a run](#differences-that-remain)" forbids. The exception was the owner's decision, for that one pull request. The rule stands for everything else. The same command then went on from the 167 rows, with the same record and approval.

**Two parts of the script's closing check failed**, after everything was written:

- **It found no `Linear ID` on any of the 459 rows.** This is a fault of the check, not of the rows. From API version 2026-12-01, a query returns only the title of each page unless it asks for more, and the script did not ask. So the script never confirmed its counts per team and status, and on the project rows it compared no property but `Name`. ENG-556 corrected the fault afterwards, tested against a stand-in for Notion only.
- **It found two pages that are not in the record (F31).** Notion's GitHub connection made both, for two pull requests of this repository opened during the work. Each new pull request adds another.

**So the result rests on these checks instead:**

- **During the run,** the script read each row back alone, before the next one, and compared its properties and body with the record. It read each relation back too. That way of reading does not have the fault.
- **The worker's check after the run** read all 459 rows through the Notion connector and compared every property and relation with the record and with Linear, and compared the recorded bodies with Linear: no fault. 8 bodies and both "From Linear" sections, fetched through the connector, equal the record.
- **The dispatcher's own check** compared sums per team with the record, and read the project rows: the new ones hold `Name`, `Repo` and the default `Status`, and on the existing one only `Tickets` changed.

**Still open:** the owner's steps [at the top](#still-to-come-from-the-owner).

## Comparing a body

Notion does not return a body as it was written. The recorded body and the fetched one are first normalized in the same way. What still differs is then sorted into content, which stops the run, and formatting, which does not. The fetched body is the text between `<content>` and `</content>`. A "From Linear" section is compared in the same way.

The table comes from one throwaway row on 2026-12-29, created and fetched through the Notion connector, then rewritten once with other content and fetched again. The script writes in another way, and [the trial](#the-trial) saw the same forms. Notion could change its output at any time: if complete rows stop agreeing, check this section before suspecting the rows.

### Forms that are equal

| Where | Written | Returned by Notion |
|---|---|---|
| Between blocks | any number of blank lines, or none | one blank line |
| Line break inside running text | a new line | `<br />` |
| Bullets | `*`, `+` or `-` | `-` |
| Numbered items | `1)` or `1.` | `1.` |
| Nested items | any indent | 2 or 3 spaces: compare the nesting level |
| Divider | `***` or `---` | `---` |
| Table separator row | `\|---\|` | `\| --- \|` |
| Bold, italic, struck | `**x**`, `*x*` or `_x_`, `~~x~~` | `<b>x</b>`, `<i>x</i>`, `<s>x</s>` |
| Inline code | `` `x` `` | `<code>x</code>` |
| Special characters in text | `_`, `<`, `*`, `~`, `$` and others, escaped or not | escaped with a backslash, such as `\_` |
| Bare address | `https://example.com` | a link whose text and target are both that address |
| A link with inline code, bold or another style in its text | ``[a `b` c](x)`` | several links side by side with the same address, `[a ](x)[<code>b</code>](x)[ c](x)`: neighboring links with one address are read as one, on both sides. With another address, or anything between them, they stay apart |
| Language of a code block | `js`, `sh`, none | `javascript`, `bash`, `javascript` |

To keep a real difference visible:

- **Split into blocks before removing any backslash.** A line that starts with an unescaped marker is a heading, bullet, checkbox, numbered item, quote or table row. The same characters escaped, or after a `<br />`, are only text. `- [ ] Step` and `- \[ \] Step` are different.
- **Never turn `<br />` into a new line.** Join the lines of a paragraph in the recorded body with `<br />` instead. Blank lines, headings, list items, table rows and code blocks always start a new block.
- **Keep `\|` escaped inside a table row**, where it separates a character from a cell border.

### Differences that remain

| Kind | What it covers | The run |
|---|---|---|
| **Content** | A word, number or character of text missing, added, changed or out of order. Any change inside code, line breaks included. A link target missing or changed. A checkbox whose checked or unchecked state can no longer be read. A "Related", "Duplicate of", "Linear project" or "Linear labels" line that is not exactly as recorded. A Workpad or Linear history section that is missing, out of place, or has its text in its title | Stops |
| **Formatting** | Everything else: bold, italic or a heading lost; a list, quote or table that became plain text with its words in order; a different nesting level; a code block's language; a link that Notion added to a file name | Lists the ticket and the place, and goes on |

To compare content, both texts lose their formatting marks and their spacing outside code, and must then be equal. A list item whose number reads differently is content, because other text may refer to it. An item that comes back with no number at all, as a bullet or as plain text, is formatting, by Q7 (a): it goes on the formatting list, and the run goes on. A difference that fits neither row clearly is content. Do not widen the rule during a run to make a row pass. The owner made one exception, for pull request 110 only ([Result of the run](#result-of-the-run)).

### What the test showed

The test was made under an earlier rule, by which any difference stopped the run.

- **First body, 3,218 characters:** headings, lists, checkboxes, a quote, a table, code, links and special characters, with "Linear labels" and "Related" lines and a Workpad. The raw texts differed; normalized, they were equal. No text was lost or cut, including one line of about 1,800 characters.
- **Changed copies of the returned text all compared as different:** the text cut at every possible point, each line removed in turn, the Workpad removed, a checkbox flipped, bold removed, an identifier in the "Related" line changed, and a table row, checkbox, bullet or heading turned into plain text. By the present rule, the lost bold and the changed block types are formatting, if the words and checkbox states are still there. The rest is content.
- **Second body: Notion really damaged it,** without an error or warning. A checkbox, a paragraph and a table came back as plain text inside the bullet above them. The bullet held double-backtick code, followed by a checkbox with no blank line between. By the present rule this is formatting, if every word and the state of the checkbox are still there.
- **Notion changes some plain text:** a file name such as `notes.md` becomes a link to `http://notes.md`, an address such as `www.example.com` becomes a link in the same way, and `__init__` becomes a bold "init". The last one is content, because characters are gone. The dry run writes all three as inline code, so none should occur. In inline code, a file name was left alone.
- **A Linear cross-reference tag** is stored as literal text, with a warning. One write with an image was refused, and wrote nothing.
- **Not tested here:** the other cases on [the trial's list](#the-trial), which has their results.

## Undo

Safe only until the first migrated ticket is authorized: work done on one since the run would go with it.

The items on project rows and project pages are done by the owner by hand, until P8 in [the spec](../specs/ENG-57/spec.md#still-open) is answered.

- **Tickets:** move every row whose `Linear ID` is not empty to the trash. Their relations and lines go with them. A native ticket has no `Linear ID` and is not touched.
- **Projects the run created:** trash the rows in the run record, after checking that no other ticket is related to them ([decision 4](#open-decisions-for-the-owner)).
- **A project page that existed before the run:** remove the "From Linear" section and nothing else. If the section has a content difference from the record, leave it and name the page: the owner removes it by hand, because the owner's own text may be in it. The project row stays (F30).
- **Run record:** once those rows are in the trash, rename the run record so that no later run reads it. Otherwise a new run would skip every project still recorded there, and relate tickets to trashed rows.
- **Options and properties** that the owner added can stay, or be removed by hand.
- **Linear** needs no undo: the run does not write to it.

## What this replaces

The spec [ENG-57](../specs/ENG-57/spec.md) replaces two Linear tickets, NL-5 and NL-45. The owner canceled both before the run, and they moved as Canceled.

| Ticket | Part | Where it went |
|---|---|---|
| NL-5 | The move itself, which left closed tickets out | This plan, which moves every ticket |
| NL-45 | The cause of the damage in the [body test](#what-the-test-showed) | Dropped: the damage seen is a formatting difference, which no longer stops the run |
| NL-45 | Linear cross-reference tags | Written as the plain identifier ([The ticket body](#the-ticket-body)) |
| NL-45 | Untested cases: images, quotes of several lines, column alignment, a numbered list inside a bullet, `__init__` in inline code | [The trial](#the-trial) |

## Open decisions for the owner

Besides [what is still to come](#still-to-come-from-the-owner), these were asked with the dry run. Decisions 3 (category labels) and 6 (old backlog) are settled, and their numbers are not used again.

| No. | Question | Recommended |
|---|---|---|
| 1 | **Re-authorization.** Which tickets on the [re-authorization list](#re-authorization-list) to authorize and queue again | Decide after the run is verified |
| 2 | **Gate properties.** The run writes none of `Route`, `Runner` or `Authorized`. On 2026-12-28, 11 open tickets of teams A and B had labels that suggest `Route` and `Runner`, and 10 of them carried the owner-only execution label | Set the properties and tick `Authorized` yourself, from the dry run's output |
| 4 | **Project rows.** Keep a local record of the rows the run creates, or add `Linear ID` to Projects too | The local record |
| 5 | **Work in flight.** 16 tickets are In Progress, In Review or Human Review: 13 in teams A and B, 3 in team D. Finish them in Linear before the run, or move them as they are and set `Branch` by hand | Finish them. They then come over as Done |
