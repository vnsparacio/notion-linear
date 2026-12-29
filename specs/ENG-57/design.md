# Design: move every Linear ticket to Notion

> Owner's test: which component owns this? What breaks for old clients? What new dependency is accepted?

Written for the decisions in [spec.md](spec.md#decisions). The questions a part depends on are named beside it.

## State owner

Linear until the run is verified, then Notion. In between, the dry-run record is the only source the run writes from: one entry per ticket and per Notion project, kept in a git-ignored folder that is not inside the worktree that made it, such as one in the main checkout. The documentation is the source for the rules, not this spec.

## Interfaces

- **Tickets**: two new date properties, `Linear created` and `Linear closed` (Q3), and new `Workstream` options (Q8). The owner adds them. Existing rows leave them empty.
- **Projects**: one row for each Linear team (Q5), four in all. This repository's exists. New `Repo` options for the others (P3). The body of a row's page gets a "From Linear" section if its team has Linear projects ([below](#a-linear-projects-own-texts), P4).
- **Ticket body**: a "Linear project" line on each ticket that has one (P1), with the ticket's milestone at its end if it has one (P5), above the "Related" line. A new collapsed section, "Linear history", directly above the Workpad (Q2). Only migrated tickets have it. Playbooks that edit the Workpad are unaffected.
- **Agent rules**: one exception, for the migration run, to the rule that agents never set Done, Canceled or Duplicate.

An old client sees more closed rows. The working views (Board, Needs me, Dispatch queue, Running, Triage) hide them already; the All view shows them. The control room's "All" list grows, and its limit of 999 rows is about half used after the run.

## Data flow

1. The owner settles what is [still open](spec.md#still-open). The pairs of team and project, confirmed by the owner (P2), are on the ENG-57 ticket in Notion and stay out of this repository.
2. The dry run reads Linear, applies the rules and saves the record. It writes to neither tracker.
3. The owner approves the dry run's counts and lists.
4. The token's reach is checked (F21). The run creates the project rows that do not exist yet and writes the "From Linear" sections (P4, P5), then creates the tickets, one at a time. It reads each back and compares it before the next.
5. When every row exists, it sets `Parent` and `Blocked by`.
6. It checks the totals against the record and Linear, and gives the owner the re-authorization list, the formatting list and the file list.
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

Move every row with a `Linear ID` to the trash, then the project rows that the run created, as the plan's Undo section says. On a project page that existed before the run, remove the "From Linear" section and nothing else (F30). If the section has a content difference from the record, leave it and name the page: the owner removes it by hand, because the owner's own text may be in it. Work done on a migrated ticket since the run would go with it, so undo is safe only until the first one is authorized. Linear is unchanged throughout.
