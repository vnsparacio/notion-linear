# Design: move every Linear ticket to Notion

> Owner's test: which component owns this? What breaks for old clients? What new dependency is accepted?

Written for the decisions in [spec.md](spec.md#decisions). The questions a part depends on are named beside it.

## State owner

Linear until the run is verified, then Notion. In between, the dry-run record is the only source the run writes from: one entry per ticket and per Notion project, kept in a git-ignored folder that is not inside the worktree that made it, such as one in the main checkout. The documentation is the source for the rules, not this spec.

## Interfaces

- **Tickets**: two new date properties, `Linear created` and `Linear closed` (Q3), and new `Workstream` options (Q8). The date properties exist: the dispatcher added them on 2026-12-29, on the owner's word. The owner adds the options. Existing rows leave them empty.
- **Projects**: one row for each Linear team (Q5), four in all. This repository's exists. The run creates the other three (P3, P6). The owner adds their `Repo` options first. The body of a row's page gets a "From Linear" section if its team has Linear projects ([below](#a-linear-projects-own-texts), P4).
- **Ticket body**: a "Linear project" line on each ticket that has one (P1), with the ticket's milestone at its end if it has one (P5), above the "Related" line. A new collapsed section, "Linear history", directly above the Workpad (Q2). Only migrated tickets have it. Playbooks that edit the Workpad are unaffected.
- **Agent rules**: two exceptions, both for the migration run only. One is to the rule that agents never set Done, Canceled or Duplicate. The other is [for project rows](#the-exception-for-project-rows) (P6).

An old client sees more closed rows. The working views (Board, Needs me, Dispatch queue, Running, Triage) hide them already; the All view shows them. The control room's "All" list grows, and its limit of 999 rows is about half used after the run.

## Data flow

1. The pairs of team, project and repository (P2, P3) are on the ENG-57 ticket in Notion and stay out of this repository.
2. The dry run reads Linear, applies the rules and saves the record. For each project, the record says whether its row exists or is new, with its `Name`, `Repo` and "From Linear" section. It writes to neither tracker. It reads Linear through the connector, and code makes the script's source file from the saved results, so that no agent retypes text. If that does not work, the step stops: a key for Linear is a new secret, which nobody has approved.
3. The owner approves the dry run's counts and lists.
4. The token's reach is checked (F21), and so are the options. The run saves what Projects and its pages hold, beside the record, once: a restart uses the same copy (F31). It creates the project rows that do not exist yet and writes the "From Linear" sections (P4, P5), then creates the tickets, one at a time. It reads each back and compares it before the next.
5. When every row exists, it sets `Parent` and `Blocked by`.
6. It checks the totals against the record and Linear, and Projects against the saved copy (F31), and gives the owner the re-authorization list, the formatting list and the file list.
7. The session records are searched for the token (F29). The owner revokes it, and the script confirms that Notion refuses it (F23). If the work stops earlier, at whatever step, this one is still done, then.

## A Linear project's own texts

Decided in P4 and P5: they go on the page of the team's Notion project. The rules say that a page always has a parent, and that project documents go under the project's row. Text in the body of that row's page meets both, because no page is created.

- One section, "From Linear", at the end of the page body. It opens with the "Copied from Linear" line. The rest of the page is not touched.
- In it, one heading for each Linear project of the team, with the name in the record. Under the heading, where they exist: the status, priority, lead and target date as text, one labelled line for each (P5); the short and the long description; the links; and the milestone with its description and date. The page's own properties, such as `Status` and `Lead`, are not set from them.
- A team with no Linear project gets no section.
- The 6 updates are not copied. The dry run counts them as dropped.
- Before writing, the run looks for the section. If it is there with no content difference from the record, it goes on; if it differs, it stops. So a restart never adds a second one, and the run never overwrites or removes text on the page.
- **After such a stop,** whether the cause is a write that was cut off or a later edit, the owner deletes the whole section by hand, first moving anything worth keeping to another part of the page, and starts the run again. The run then finds no section and writes it from the record.

The section is compared like a ticket body, below. The place at the end of the page, the section's name, the order and labels of its lines, and the way out of a stop are the planner's choice, not the owner's answer.

## The exception for project rows

Decided in P6. The run may do two things to Projects, and nothing else:

1. **Create** the rows that the approved record marks as new, with the `Name` and `Repo` that the record gives. It sets no other property. Notion gives `Status` its default, and the owner sets the rest.
2. **Write** the one "From Linear" section that the record holds for a row, in the body of a new row or of the existing one. By the counts in [spec.md](spec.md#current-behavior), two of the new rows get a section, and the third and the existing row get none.

It adds no property and no option. Notion can add a missing option by itself when a row is written with it, so the run checks the options first and stops if one is missing. The check is F31, and F33 shows that it can fail. Notion says that its search is not a complete inventory, so F31 can miss a page elsewhere. The other half is F21: the token reaches nothing but the two databases.

**Who changes the rules, and when:** the ticket of step 1b in [plan.md](plan.md#work-order), before the dry run. The run may not start before it is merged.

**`AGENTS.md`**, Rules. The last sentence of "Notion pages have a parent, always", now "The one exception is the Control room page [...]", becomes:

```markdown
Two exceptions: the Control room page under the Engineering page ([D22](docs/decisions.md#d22-the-control-room-page-is-the-one-page-created-without-a-parent)), and the project rows that the migration run may create in the Projects data source (Workflow rules).
```

**`AGENTS.md`**, Workflow rules. In "On the status of a new row, one exception", the last sentence becomes:

```markdown
This exception and the next one cover nothing else that agents are barred from, and no other agent or run.
```

Directly after it, a new rule:

```markdown
On project rows, one exception: the migration run in `docs/migration-plan.md` may create the rows in Projects that its dry-run record marks as new, once the owner has approved that record, with the `Name` and `Repo` that the record gives and no other value. In the body of those rows and of the existing project row, it may write the one "From Linear" section that the record holds for the row. It changes no other property and no other text of a project row, adds no property or option, and creates no page outside Tickets and Projects.
```

**`docs/architecture.md`**, Rules for agents, rule 1:

```markdown
Write only to rows in Tickets, the body of your own ticket, or pages under your project's row. The migration run has an exception in `AGENTS.md`, Workflow rules, for the project rows and the "From Linear" sections in its approved record.
```

**`docs/playbooks/tracker.md`**, Never. At the end:

```markdown
The migration run may also create project rows and write one section on a project page, only as `AGENTS.md`, Workflow rules, says.
```

**`docs/migration-plan.md`**, in six places:

- Still to come from the owner: the rows for the date properties and for the project rows go. The row for the options says that the three new `Repo` options must be there before the run.
- Statuses, the last sentence:

  ```markdown
  The run's exceptions are in [AGENTS.md](../AGENTS.md#workflow-rules): one for this table and one for [project rows](#projects). They cover nothing else.
  ```

- Projects, from "This repository's project exists" to the end of that paragraph:

  ```markdown
  This repository's project exists, and the other three are new rows. The run creates the rows that the approved record marks as new, with the `Name` and `Repo` in the record and no other value. Notion sets `Status` to its default, and the owner sets the rest. The names and repositories are on the ENG-57 ticket in Notion.
  ```

- Order of operations, step 1, at the end:

  ```markdown
  If an option that the record uses is missing, stop: the run adds none. Then save the rows of Projects with their pages, and the list of what the token reaches, beside the record. A restart keeps the first copy (F31).
  ```

  Step 2, up to "Then, for a team with Linear projects":

  ```markdown
  **Projects.** Use the row that the record names as existing. For a row that the record marks as new, look the Linear team up in the run record, and skip it if a row is recorded. If it is not recorded but a query of Projects filtered on `Name` finds a row, stop and ask the owner: a stopped run may have created it. Otherwise create the row with the `Name` and `Repo` in the record, read it back, compare it and record its page at once.
  ```

- Order of operations, step 5, after its first sentence:

  ```markdown
  Compare Projects, its pages and what the token reaches with the copy saved in step 1. Anything new or changed that the record does not account for fails the check (F31).
  ```

- Undo, before its list:

  ```markdown
  The items on project rows and project pages are done by the owner by hand, until P8 in [the spec](../specs/ENG-57/spec.md#still-open) is answered.
  ```

Two more documents state facts that this amendment changes. The same ticket corrects them: `docs/decisions.md`, D23, gets P3 and P6 as [spec.md](spec.md#answered-in-the-dispatching-session) records them, and P7 and P8 as open; `docs/schema.md` no longer says that the two date properties are missing.

## The token

The rule is in [Constraints](#constraints): only the script reads the file. It is kept in three ways, and none is enough alone.

- **The script is given a path, never a value.** Its only token input is the path of the file. It has no option or environment variable for the value, and stops if one is used. A worker then has no reason to open the file (F28).
- **The session records are searched.** The script reads the token itself and looks for it in the saved record of each session that worked on steps 2 to 4. It prints the number of matches, never the token. It also lists each command or file read in those records that names the token file. Only two kinds are allowed: starting the script, and `git check-ignore` (F29).
- **The owner judges what a search cannot show,** such as a session with no saved record, or a file read without naming it. See [Needs judgment](checks.md#needs-judgment).

If any of them shows a breach, the work stops and the owner revokes the token at once. A new one is needed to go on.

## Comparing a body

Replaces "Any difference left is a mismatch" in the plan (Q7). The plan's table of equal forms stays, and is applied first. Differences that remain are sorted into two kinds:

| Kind | What it covers | The run |
| --- | --- | --- |
| **Content** | A word, number or character of text missing, added, changed or out of order. Any change inside code, line breaks included. A link target missing or changed. A checkbox whose checked or unchecked state can no longer be read. A "Related", "Duplicate of", "Linear project" or "Linear labels" line that is not exactly as recorded. A Workpad or Linear history section that is missing, out of place, or has its text in its title | Stops |
| **Formatting** | Everything else: bold, italic or a heading lost; a list, quote or table that became plain text with its words in order; a different nesting level; a code block's language; a link that Notion added to a file name | Is listed, and the run goes on |

To compare content, both texts lose their formatting marks and spacing outside code, and must then be equal. Two examples from the plan's test:

- The checkbox, paragraph and table that came back as plain text inside a bullet are formatting, if every word and the state of the checkbox are still there.
- `__init__` that became a bold "init" is content, because characters are gone. The dry run already prevents it by writing the name as code.

A difference that fits neither row clearly is content. The rule is not widened during a run.

## What the documents change to

This is step 1, done in ENG-67. What changes after it is in [The exception for project rows](#the-exception-for-project-rows).

| File | Change |
| --- | --- |
| `docs/migration-plan.md` | Scope: every ticket, closed ones and team D included. Counts: those in [spec.md](spec.md#current-behavior) as the new baseline. Status table: closed statuses move. Projects: one row for each Linear team, in place of one for each Linear project (Q5), a "Linear project" line on the ticket (P1) with the ticket's milestone at its end (P5), and the project's status, priority, lead and target date as text (P5), with its descriptions, links and milestone, in a "From Linear" section on the page of the team's Notion project, updates dropped (P4). Undo: the "From Linear" section, as in [Rollback](#rollback). Comments, dates and pull requests: Q2, Q3, Q9. Relation rules: a closed ticket is in the set, so nothing is dropped for being closed; the "Related" line moves from directly above the Workpad to above Linear history. Comparing a body: the section above. Cross-reference tags: written as the plain identifier (Q12). Order of the run: the trial comes first, and the write method is Q11. Open decisions 3 and 6 are removed. It says that this spec replaces NL-5 and NL-45 |
| `docs/architecture.md` | Rollout step 5 becomes: move every ticket from Linear, closed ones included, following the migration plan. "Closed history stays in Linear as an archive" goes. In the mapping table, a Linear team becomes a row in Projects (Q5), a Linear project becomes a line in the ticket body (P1) and a heading on its team's project page (P4), and there are new rows for dates, comments and pull requests. Rule 4 for agents names the migration run's exception |
| `docs/schema.md` | The new properties, the Linear history section, the "From Linear" section of a project page (P4, P5), and the note on `Linear ID` |
| `docs/decisions.md` | A new entry with the owner's answers. The proposed "Migration" item, which says that closed history stays in Linear, is removed |
| `AGENTS.md`, `docs/playbooks/tracker.md` | The exception for the migration run (F12). Transition: the migration moves every `NL-n` ticket, not only open ones. The file list in `AGENTS.md` no longer calls the plan one for open tickets |
| `README.md` | The status line and the paragraph about open tickets |

## Constraints

| Item | Binding or preference | Why |
| --- | --- | --- |
| Nothing is written to Linear | Binding | It is the only copy until the run is verified, and the way back |
| The run never sets `Authorized`, `Runner`, `Route` or `Assignee`, and never uses Ready for Agent | Binding | The gate belongs to the owner |
| Nothing is created before the owner approves the dry run | Binding | 459 rows are tedious to undo |
| Every created row is read back and compared before the next one | Binding | Notion has damaged a body without reporting an error |
| A content difference stops the run | Binding (Q7) | D2 speaks of formatting, not of lost text |
| The migration creates no page other than rows in Tickets and Projects | Binding (repository rule) | A page without a parent lands in the owner's private section |
| In Projects, the run creates only the rows that the approved record marks as new, with the record's values, and writes only the one "From Linear" section that the record holds for a row. It changes nothing else there and adds no property or option | Binding (P6) | It is what the owner accepted, and the rules bar agents from the rest |
| Copied comments carry the "Copied from Linear" line | Binding (Q2) | Old comments contain requests that an agent could follow |
| Names, identifiers and the mapping stay out of commits and pull requests, other than `NL-n` ids | Binding | The repository is public |
| The Notion token is limited to the two databases, kept in a git-ignored file, and revoked after the run, or as soon as the work stops. No agent opens the file or handles the value: only the script reads it | Binding (Q11) | It can write to every ticket |
| The record outlives the worktree that made it | Binding | The run and a restart both read it |
| One script that builds, creates and compares | Preference | The comparison is then the tested one |

New dependencies: none in the repository. A Notion token for the length of the work (Q11).

## Alternatives

- **A separate archive for closed tickets.** Ruled out by D1.
- **Closed tickets later, in a second run.** Relations between open and closed tickets would have to be repaired across two runs.
- **An importer.** The decision log records that no usable one was found.

## Trade-offs

- Search in Notion returns old tickets along with current ones.
- Ticket numbers no longer follow time: an old ticket gets a higher `ENG-n` than a newer one.
- Some tables and lists may become plain text for good.

## Rollback

Move every row with a `Linear ID` to the trash, then the project rows that the run created, as the plan's Undo section says. On a project page that existed before the run, remove the "From Linear" section and nothing else (F30). If the section has a content difference from the record, leave it and name the page: the owner removes it by hand, because the owner's own text may be in it. Work done on a migrated ticket since the run would go with it, so undo is safe only until the first one is authorized. Linear is unchanged throughout. Whether an agent may do the part on project rows and pages is open (P8): until it is answered, the owner does that part by hand.
