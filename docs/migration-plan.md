# Migration plan: Linear to Notion

What a migration of open work would move, how each value maps, and what has no home. Nothing has been migrated. The only write so far is one throwaway test row in Notion, for the [body comparison](#comparing-a-body).

- **Queried:** 2026-12-28, from Linear, read-only. The Notion side is [schema](schema.md) and the mapping in [architecture](architecture.md#mapping-from-linear); the live Notion databases were not queried for the mapping or the counts. The only queries of them were of Tickets, on 2026-12-29, for the [body comparison](#comparing-a-body) test.
- **Counts are a baseline.** Every count here is from that date. Issues will open, close and move before the run, so the [dry run](#dry-run) counts again and shows the differences, and the owner approves the dry run's numbers, not these.
- **Open** means status type triage, backlog, unstarted or started. Archived, completed, canceled and duplicate issues are not moved.
- **Teams** are Team A, B and C. The legend is a comment on the ticket for this plan, not in this repository. The tracker of this project is not part of the migration.
- **Schema additions:** the `Linear ID` text property on Tickets, the `Local` runner and the `pi` and `swift` routes are live in Notion and pending in [schema](schema.md) (pull request #10). No open issue maps to `Local`, `pi` or `swift`.
- **Gate properties:** the run never sets `Route`, `Runner` or `Authorized`, and never moves a ticket to Ready for Agent. They belong to the owner; the dry run prints the values the labels suggest, and the run lists the tickets [for the owner to re-authorize](#re-authorization-list).

## Summary

| | Team A | Team B | Team C | Total |
|---|---|---|---|---|
| Open issues | 59 | 3 | 0 | 62 |
| Projects with open issues | 6 | 1 | 0 | 7 |
| Blocked-by relations, both ends open | 16 | 0 | 0 | 16 |
| Parent and sub-issue relations, both ends open | 8 (under 3 parents) | 0 | 0 | 8 |
| Of those relations, crossing a team boundary | 0 | 0 | 0 | 0 |

Team C has no open issues, so nothing of it moves.

## Open issues by status

Every workflow status the source teams define, not only those in use. A dash means the team does not have that status.

| Linear status | Team A | Team B | Team C | Notion `Status` |
|---|---|---|---|---|
| Triage | 0 | - | - | Triage |
| Watch | 4 | - | - | Watch |
| Backlog | 42 | 2 | 0 | Backlog |
| Todo | 0 | 0 | 0 | Backlog (no equivalent) |
| Ready for Agent | 1 | 0 | 0 | Backlog; on the [re-authorization list](#re-authorization-list) |
| In Progress | 2 | 0 | 0 | In Progress |
| Rework | 0 | 0 | 0 | Rework |
| In Review | - | 1 | 0 | In Review |
| Human Review | 10 | - | - | In Review |
| Merging | 0 | - | - | Merging |
| Done | not moved | not moved | not moved | Done |
| Canceled | not moved | not moved | not moved | Canceled |
| Duplicate | not moved | not moved | not moved | Duplicate |

## Projects

One row in Projects per Linear project with open issues. Project names are omitted; the numbers only separate the rows.

| Team | Project | Open issues | Open issues by status |
|---|---|---|---|
| A | 1 | 34 | Backlog 17, Human Review 10, Watch 4, In Progress 2, Ready for Agent 1 |
| A | 2 | 7 | Backlog 7 |
| A | 3 | 6 | Backlog 6 |
| A | 4 | 5 | Backlog 5 |
| A | 5 | 5 | Backlog 5 |
| A | 6 | 2 | Backlog 2 |
| B | 1 | 3 | Backlog 2, In Review 1 |

Every open issue belongs to a project. Team A has one more project with no open issues; it is not moved.

| Linear project field | In use (A / B) | Projects property |
|---|---|---|
| Name | 6 / 1 | `Name` |
| Status Backlog | 6 / 0 | `Status` Backlog |
| Status In Progress | 0 / 1 | `Status` In Progress |
| Priority Urgent, High, Medium | 5 / 1 (A: 1 Urgent, 2 High, 2 Medium; B: 1 Urgent) | `Priority`, same value |
| Priority none | 1 / 0 | left empty |
| Short description | 6 / 1 | `Summary` |
| Long description | 6 / 1 | Row page body, Vision section |
| Lead | 5 / 1 | `Lead` |
| Target date | 0 / 1 | `Target date` |
| Team | 6 / 1 | `Repo`: the GitHub `owner/name` of the project's repository, supplied by the owner at run time |
| Links | 1 / 1 | No property: list in the page body |
| Milestones | 1 / 0 | No property: list in the page body |
| Project updates | 0 / 1 | No home (6 updates): proposed dropped, stays in Linear |

## Labels

Every label on an open issue. Lane and execution-system label names are generalized.

| Label | Team A | Team B | Notion property and value |
|---|---|---|---|
| Improvement | 4 | 2 | `Type` Improvement |
| Feature | 0 | 1 | `Type` Feature |
| source: human | 28 | 0 | `Source` Human |
| source: Product Scout | 4 | 0 | `Source` Product Scout |
| source: Repo Steward | 1 | 0 | `Source` Repo Steward |
| agent-standard | 10 | 0 | Suggests `Route` standard and `Runner` Codex. Owner applies |
| route:standard | 0 | 1 | Suggests `Route` standard. Owner applies |
| Claude agent label | 0 | 1 | Suggests `Runner` Claude. Owner applies |
| Owner-only execution label | 10 | 0 | `Authorized`, left unticked by the run (open decision 2). Also suggests `Runner` Codex. Owner applies |
| Workstream labels, one per lane (2 labels) | 0 | 3 | `Workstream`, one option per lane, added before the run |
| reliability | 27 | 0 | No property: keep as text in the body (open decision 3) |
| security | 20 | 0 | same |
| tech-debt | 16 | 0 | same |
| architecture | 14 | 0 | same |
| documentation | 10 | 0 | same |
| agent-quality | 10 | 0 | same |
| research | 4 | 0 | same |
| product-discovery | 4 | 0 | same |

- 10 Team A issues have no label.
- The 10 issues with `agent-standard` are the same 10 that carry the owner-only execution label.
- No open issue has a Bug label, a deep route label or an Observability Steward source label.
- Where no label gives `Type`, `Workstream` or `Source`, the property is left empty.
- The run leaves `Route` and `Runner` empty on every ticket, so no migrated ticket is dispatchable until the owner sets them.

## Other issue fields

| Linear field | Team A | Team B | Notion |
|---|---|---|---|
| Title | 59 | 3 | `Title` |
| Identifier | 59 | 3 | `Linear ID`. `Ticket ID` is assigned by Notion |
| Description | - | - | Ticket body. No open issue's description links a file uploaded to Linear |
| Priority High | 22 | 0 | `Priority` High |
| Priority Medium | 18 | 0 | `Priority` Medium |
| Priority Low | 4 | 0 | `Priority` Low |
| Priority Urgent | 0 | 1 | `Priority` Urgent |
| No priority | 15 | 2 | left empty |
| Assignee | 10 | 1 | Dropped: agents never assign tickets to a person (see [architecture](architecture.md#why-this-does-not-clutter)) |
| Estimate, due date, cycle, milestone | 0 | 0 | Nothing to move |

`Risk` has no Linear source and stays empty.

## Comments, attachments and relations with no home

| Item | Team A | Team B | Proposal |
|---|---|---|---|
| Workpad threads | 10 | 0 | Ticket body, Workpad section |
| Plan and handoff comments | 0 | 2 | Ticket body, Workpad section |
| Other comment threads | 6 (on 2 issues) | 0 | Ticket body, under a "Linear history" heading in the Workpad |
| Replies inside the threads above | 2 | 0 | Keep with their thread |
| Documents (issue, project or other) | 0 | 0 | Nothing to move |
| Issue attachments | 0 | 1 (a repository link) | Link in the body. Use `PR` only for a pull request |
| Related relations, both ends open | 30 | 0 | No relation property: keep as a ["Related" line](#related-lines) in both bodies |
| Related relations to a closed issue | 22 | 5 | Dropped |
| Blocked-by relations on a closed issue | 10 | 0 | Dropped: already satisfied |
| Duplicate relations from closed issues | 2 | 0 | Dropped |
| Creator, created and updated dates, status history | all | all | Dropped: Notion sets its own times. Linear stays as the archive |

Reactions and subscribers were not checked and are proposed dropped.

## Relation rules

The set is the open issues of the source teams. These rules decide every relation of an issue in it.

| Other end | Relation | Rule | Baseline count (A / B) |
|---|---|---|---|
| In the set | Blocked-by | Set `Blocked by` | 16 / 0 |
| In the set | Parent and sub-issue | Set `Parent` | 8 / 0 |
| In the set | Related | ["Related" line](#related-lines) in both bodies, written with the body in [step 4 of the run](#order-of-operations-for-the-real-run) | 30 / 0 |
| Closed issue | Blocked-by | Dropped: the blocker is resolved | 10 / 0 |
| Closed issue | Related | Dropped and counted | 22 / 5 |
| Closed issue | Duplicate | Dropped and counted | 2 / 0 |
| Closed issue | Parent, or an open issue blocking it | Dropped and counted | 0 / 0 |
| Open issue outside the set | Any | The run stops | 0 / 0 |

Closed means completed, canceled or duplicate.

### Related lines

A ticket with at least one kept Related relation has one line in its body, directly above the Workpad section:

`Related: ABC-12, ABC-34`

It names the other tickets by their Linear identifier, the value in their `Linear ID` property, as plain text: each identifier once, sorted by team key and then number. It never names an `ENG-n` or links a Notion page, because the other row may not exist yet when the body is written. To follow a line, filter Tickets on `Linear ID`.

The dry run builds the line as part of the body in the record. [Step 4 of the run](#order-of-operations-for-the-real-run) writes it when it creates the row, and no step adds or edits it afterwards.

## Re-authorization list

A ticket that was authorized or queued in Linear (it carries the owner-only execution label, or its status is Ready for Agent) is not authorized or queued by the run. The one in Ready for Agent lands in Backlog; the others take the status in the table above. All are left with `Authorized`, `Runner` and `Route` unset.

The run writes a list of these tickets to `.scratch/`, by `Linear ID`, with the Linear status and the suggested `Route` and `Runner`, and gives it to the owner to re-authorize in Notion. At the baseline it has 10 tickets, all in Team A: the 10 with the owner-only execution label, which include the 1 in Ready for Agent.

## Order of operations for the real run

Steps 3 to 5 work from the dry-run record the owner approved in step 2. The numbers in brackets are the baseline; the approved record decides. A stopped run restarts at step 3 with the same record: it does not repeat the dry run or build the bodies again.

1. **Prepare.** Confirm `Linear ID` is on Tickets. The owner adds the `Repo` and `Workstream` options and gives the run each project's `owner/name`, kept in `.scratch/`. Dispatchers for both trackers are stopped and nobody edits the source issues until step 6 is done.
2. **Dry run** (below). The owner approves its output, including every difference from the baseline. Nothing is created before that.
3. **Projects.** Before each create, look up the Linear project id in the run record (`.scratch/`) and skip it if present. If it is not recorded but a rows-mode query of Projects filtered on `Name` finds a row, stop and ask the owner: a stopped run may have created it. Otherwise create the row, with `Repo`, and record its page against the id at once. One row per project in the record (7).
4. **Tickets.** Create one row per ticket in the record (62) with properties and the complete body, including its ["Related" line](#related-lines), in the same create. `Route` and `Runner` stay empty, `Authorized` unticked, and the row is related to its project. So that a stopped run can be restarted, before each create query the Tickets data source in rows mode, filtered on the `Linear ID` property equal to that issue's identifier (as [the tracker reference](playbooks/tracker.md#find-a-ticket) looks rows up, not with Notion search):
   - **No match:** create the row, then fetch it at once and compare its properties, body and project with the dry-run record, the body by the [comparison rule](#comparing-a-body). Create the next row only when they agree. Notion can damage a body [without reporting an error](#what-the-test-showed), so a create that succeeded proves nothing. On a mismatch, stop and report it to the owner, as for a row that already existed.
   - **One match:** fetch it and compare its properties, body and project with the dry-run record. Compare the body by the [comparison rule](#comparing-a-body), never as raw text: Notion returns the same body written differently. The recorded body already has the "Related" line, so a complete row agrees. Leave out `Parent`, `Blocked by` and their reverse properties, which step 5 may already have set. If the rest agrees, skip the row. If anything is missing or differs, stop and report it to the owner. The run never appends to or repairs an existing body; the owner corrects the row, or trashes it so that the restart creates it whole.
   - **More than one match:** stop and report it to the owner. The run does not pick one or delete any.
5. **Relations.** Only now that every row exists: set `Parent` (8) and `Blocked by` (16) from the record. "Related" lines are already in the bodies. Setting them again after a restart changes nothing.
6. **Verify.** Compare counts per project, status and label with the approved dry run, not the baseline. Every row was compared with the dry-run record in step 4, so here fetch a sample, including some with a "Related" line, and compare it with the source issues in Linear: that finds a mistake in the record itself. Read the relations of step 5 back as well. Give the owner the [re-authorization list](#re-authorization-list).

## Comparing a body

Notion does not return a body as it was written, so a raw comparison would stop a restart on every complete row. Normalize the recorded body and the fetched one in the same way, then require them to be equal. The fetched body is the text between `<content>` and `</content>`.

This rule comes from one throwaway row on 2026-12-29, created and fetched through the Notion connector, then rewritten once with other content and fetched again. Notion could change its output at any time. If complete rows stop agreeing, check this section before suspecting the rows.

### The rule

Treat these as equal, and nothing else:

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
| Language of a code block | `js`, `sh`, none | `javascript`, `bash`, `javascript` |

To keep a real difference visible:

- **Split into blocks before removing any backslash.** A line that starts with an unescaped marker is a heading, bullet, checkbox, numbered item, quote or table row. The same characters escaped, or after a `<br />`, are only text. `- [ ] Step` and `- \[ \] Step` are different.
- **Never turn `<br />` into a new line.** Join the lines of a paragraph in the recorded body with `<br />` instead. Blank lines, headings, list items, table rows and code blocks always start a new block.
- **Keep `\|` escaped inside a table row**, where it separates a character from a cell border.
- **Compare code exactly**, inline or in a block. A block's language may differ only as the table says: `python` returned as `javascript` is a mismatch.
- **A file name that became a link, or `__x__` that became bold, is a mismatch.** The [dry run](#dry-run) writes both in a form that Notion should leave alone, so neither should occur.
- Compare everything else exactly and in order: words, checkbox state, formatting, link targets and the `<toggle>` lines of the Workpad.

Any difference left is a mismatch, and the run stops as step 4 says. Do not widen the rule during a run to make a row pass.

### What the test showed

- **First body, 3,218 characters:** headings, lists, checkboxes, a quote, a table, code, links and special characters, with the "Linear labels" and "Related" lines and a Workpad with a "Linear history" part. The raw texts differed; normalized, they were equal. No text was lost or cut, including one line of about 1,800 characters.
- **The rule still catches damage.** Changed copies of the returned text all compared as different: the text cut at every possible point, each line removed in turn (the "Related" line among them), the Workpad removed, a checkbox flipped, bold removed, an identifier in the "Related" line changed, and a table row, checkbox, bullet or heading turned into plain text.
- **Second body: Notion really damaged it, and the rule caught it.** A checkbox, a paragraph and a table came back as plain text inside the bullet above them. Notion reported no error or warning about it. Everything before and after agreed. The bullet held inline code with a backtick inside it (double-backtick code), followed by a checkbox with no blank line between. Which of the two caused it was not tested.
- **Notion changes some plain text:** a file name such as `notes.md` becomes a link to `http://notes.md`, an address such as `www.example.com` becomes a link in the same way, and `__init__` becomes a bold "init". In inline code, a file name was left alone. The first body had one `notes.md` and one `__init__` in plain text. The rule used in the test accepted both; the rule above does not, and those two were its only differences in the first body when it was applied to the same saved texts. `__init__` in inline code was not tested.
- **A Linear cross-reference tag** (`<issue ... />`) is stored as literal text, with a warning.
- **Not tested:** images on their own, quotes of several lines, column alignment in a table, and a numbered list inside a bullet. One write with an image in the second body was refused, and wrote nothing. The rule has no allowance for these, so a difference there stops the run.

## Dry run

The dry run makes no write call to either tracker.

1. Query Linear again for open issues and their projects, with the same filters as this plan. These are the fresh counts.
2. Apply the mappings and [relation rules](#relation-rules) above and build one record per row that would be created, with its properties and full body, "Related" line included, plus the lists of kept and dropped relations. Save them in `.scratch/` as the dry-run record. In each body, outside code and links, write a file name (`notes.md`), an address without `https://` (`www.example.com`) and a name in double underscores (`__init__`) as inline code, and other bold text as `**x**`: Notion [changes them](#what-the-test-showed) otherwise. List every line changed this way in the output, for the owner to check.
3. Print the records, one line each. A project line has the Linear project id, `Status`, `Priority` and `Repo`. A ticket line has `Linear ID`, the Linear project id, `Status`, `Priority`, `Type`, `Workstream`, `Source`, the identifiers in its "Related" line, and the suggested `Route` and `Runner`, marked as for the owner to set and not written by the run. Then print the re-authorization list, and the totals, including kept and dropped relations by rule. Each total shows the baseline, the fresh count and the difference, with the changed ones listed first.
4. Stop and report, without creating anything, if:
   - a status, priority, label, relation or other field in use has no rule in this plan. That includes anything the plan lists as "Nothing to move" because its count was 0, such as an estimate, a due date, a document or a file uploaded to Linear;
   - a project has no `owner/name`;
   - a relation points at an open issue outside the set; or
   - the records do not add up to the fresh counts: one record per open issue and per project, and every relation either kept or dropped. This catches a mistake in building the records, not a wrong filter in the query: that shows only as a difference from the baseline, for the owner to notice in step 5.

   The owner settles the cause, by adding the rule or value or by changing the issue in Linear, and the dry run starts again. A relation to a closed issue never stops the run.
5. A total that differs from the baseline is not a stop. The owner reads the differences and either approves the output, which makes the fresh counts the ones the run is checked against, or asks for a change and a new dry run. This plan's counts do not have to be edited first.

The output, the dry-run record and the run record hold issue identifiers, project ids and repository names, so they stay in a git-ignored path (`.scratch/`), never in a commit or pull request. Keep them until the run is verified: the owner uses the suggested values, a restart uses the dry-run record, and undo uses the run record.

## Undo

- **Tickets:** every migrated ticket carries `Linear ID`. Filter Tickets to rows where `Linear ID` is not empty and move them to the trash. Their relations and "Related" lines go with them.
- **Projects:** `Linear ID` is on Tickets only, so it does not find project rows. Trash the rows recorded in step 3, after checking that no other ticket is related to them (open decision 4).
- **Run record:** once those rows are in the trash, rename the run record in `.scratch/` so that no later run reads it. Otherwise step 3 of a new run would skip every project still recorded there, and step 4 would relate tickets to trashed rows. A new run starts at step 1 with an empty run record.
- **Options** added to `Repo` and `Workstream` can stay, or be removed by hand.
- **Linear** needs no undo: the run does not write to it.

## Open decisions for the owner

1. **Re-authorization.** Which of the 10 tickets on the [re-authorization list](#re-authorization-list) to authorize and queue again. Recommended: decide after the run is verified.
2. **Gate properties.** The run writes none of `Route`, `Runner` or `Authorized`. 11 tickets have labels that suggest `Route` and `Runner`, and 10 of them carry the owner-only execution label. Recommended: set the properties and tick `Authorized` yourself from the dry-run output.
3. **Category labels** (8 labels in the table above). Recommended: keep them as a "Linear labels" line in the body. The alternative is a new multi-select property.
4. **Project rows.** Keep a local record of created rows (recommended), or add `Linear ID` to Projects too.
5. **Work in flight.** 13 issues are In Progress, In Review or Human Review. Finish them in Linear before the run (recommended), or move them and set `PR` and `Branch` by hand. Finishing them lowers the totals; the dry run shows by how much.
6. **Old backlog.** Move all 62, or close stale issues in Linear first. Closing them lowers the totals in the same way.
