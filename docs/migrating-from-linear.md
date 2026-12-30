# Move your Linear workspace to Notion

This guide moves your Linear tickets, open and closed, into two Notion databases, with `scripts/migrate-linear.mjs`. You do not need a coding agent to run the script. You do need one, or another MCP client, for one step: [reading Linear](#8-read-linear).

The script was used for one real move, of 459 tickets, on 2026-12-30. [What that run showed](#what-the-first-real-run-showed) is at the end. It never writes to Linear. Keep Linear until you have checked the result.

## Before you start: what does not move

| In Linear | What happens to it |
|---|---|
| Assignee, creator, subscribers, reactions, last-updated date | Dropped |
| Ticket numbers | New numbers in Notion. The old identifier, such as `WEB-12`, is kept in `Linear ID` |
| Created and closed dates | Kept in `Linear created` and `Linear closed`. Notion's own created date is the day of the run |
| Linear projects | Not projects in Notion. Each becomes text: a line on its tickets and a section on the page of the team's project row. Project updates are dropped |
| Milestones | Text only |
| Comments | Text in the ticket, with date and author. Not Notion comments, so nobody is notified |
| Status changes | Text in the ticket |
| Files and pictures stored in Linear | **Not copied.** The ticket keeps a link to Linear. The link may stop working if you close the Linear workspace. Download what you need first, to a folder outside the clone |
| Trashed tickets | Not read |
| Estimate, due date, cycle, documents, initiatives, customer requests, releases and other fields | Not moved. If one is in use, the dry run stops until you agree, in the config, to drop it |
| Relations other than blocks, related, duplicate and parent | No rule. Change or remove them in Linear |
| Views, templates, automations, integrations, members, permissions | Not moved |

Linear's git branch names, reminders, SLA and triage marks, and comment edit times are not read at all. Some formatting is lost too: for example, the alignment of table columns.

## Before you start: what stops the move

Check these before you set anything up.

- **You cannot call Linear's MCP connector and save its answers to files.** Then you cannot do [step 8](#8-read-linear). A chat that only shows you the answers is not enough.
- **You have more than 50 Linear projects.** The script reads one page of projects only, and there is no way around it yet.
- **A Linear project is shared by several teams.** You can accept that it is listed under its first team only (step 9).
- **You are on Windows.** The commands here are for a macOS or Linux shell. The script has not been tried on Windows, and its check of the token file's permissions is likely to refuse there.

## Before you start: what cannot be undone

- **Undo is partial.** [`undo`](#14-undo) moves the ticket rows to Notion's trash. It leaves project rows, their "From Linear" sections, and any options and properties you added. You remove those by hand.
- **Undo is safe only until you authorize or start work on a migrated ticket.** It refuses if a row has `Authorized` ticked. Edits you made to migrated rows go to the trash with them.
- **Ticket numbers are used up.** Notion gives each new row the next unique ID, and a trashed row keeps its number. A trial uses some numbers too.
- **Trashed pages are deleted for good after a while** ([Notion's help](https://www.notion.com/help/duplicate-delete-and-restore-content)).
- **Deleting the record ends undo.** `undo` and a restart both need the record file in `.scratch/`, which [step 15](#15-revoke-the-token-and-clean-up) deletes.
- **A revoked token is gone.** That is what you want. Make a new one if you start again.
- **Closing the Linear workspace** can break the file links, and removes your way back.

## What you need

1. **A Notion workspace you own.** Only a workspace owner can create the token.
2. **A plan with room.** On a Free workspace with two or more members, Notion limits you to 1,000 blocks. A new single-member Free workspace gets 5,000. Each page and each paragraph is a block, and deleted blocks do not free room. Paid plans have no block limit ([Notion's page](https://developers.notion.com/reference/workspace-block-limits)). Hundreds of tickets need a paid plan.
3. **Time.** The real run took about 16 minutes for 459 tickets. Notion's [request limits](https://developers.notion.com/reference/request-limits) are lower on some plans, so yours may take longer. Reading Linear and settling the dry run's questions took longer than the run.
4. **Git and Node.js.** The repository's tests run on Node.js 26. Older versions have not been tried. There are no packages to install.
5. **A way to call Linear's MCP connector** and save its answers unchanged (step 8).
6. **A computer that stays awake**, and a quiet hour in which nobody edits Linear or the two Notion databases.

## 1. Get the repository

1. Run `git clone https://github.com/vnsparacio/notion-linear`. Do not download a ZIP: outside a git clone the script cannot check that your private files are ignored by git, and it cannot find your config without `--config`.
2. Open a terminal in the folder it made. Run every command from there.
3. Make the private folder: `mkdir -p .scratch`. Git ignores it. The private files of this guide go there, and step 15 deletes the folder. Keep nothing else in it, and no downloads.

Do not update the repository between the dry run and the run. A change to the code that builds the record cancels your approval.

## 2. Set up Notion

Make one page to hold two databases, `Projects` and `Tickets`. Put these properties on them. Names must match exactly, capitals included.

**Projects**

| Property | Type |
|---|---|
| Name | Title |
| Repo | Select or Text |

**Tickets**

| Property | Type |
|---|---|
| Title | Title |
| Ticket ID | Unique ID. Choose your prefix |
| Linear ID | Text |
| Status | Status |
| Project | Relation to Projects, two-way |
| Type | Select |
| Priority | Select: Urgent, High, Medium, Low |
| Source | Select |
| Workstream | Select |
| Linear created, Linear closed | Date |
| PR | URL |
| Parent | Relation to Tickets itself, two-way. Name the other side `Sub-tickets` |
| Blocked by | Relation to Tickets itself, two-way. Name the other side `Blocking` |
| Authorized | Checkbox |
| Runner, Route | Select |
| Assignee | Person |

The last four are for running agents. The run never fills them, but it checks that they exist. Leave them empty. [The schema](schema.md) says what they are for.

Then add the options. Come back to this after steps 4 and 5, when you know them. The script matches option names only, so a `Status` option can be in any group, and other options may stay. The name of the `Project` relation on the Projects side can be anything.

1. Every Notion status in your [table of statuses](#5-write-your-table-of-statuses), plus `Backlog`, which the trial uses.
2. Every value your labels map to, in `Type`, `Source` and `Workstream`.
3. The four priorities.
4. If `Repo` is a Select, every `repo` value in your config.

The script adds no option and no property. It stops and names the one that is missing.

Turn off database automations, and default page templates that fill properties, until the move is done.

## 3. Make a limited token

The token lets the script write to Notion. Give it those two databases and nothing else.

1. Open Notion's [developer portal](https://app.notion.com/developers/connections) and create an internal connection in your workspace.
2. Give it the content capabilities to read, insert and update.
3. Open the `Projects` database full screen. In the `•••` menu at the top right, choose **Add connections**, and pick your connection. Do the same for `Tickets`. Do **not** add it to the page that holds them.
4. Read the connection's access list yourself. Some Notion screens call it **Content access**. It must show the two databases and nothing else.
5. Copy the token from the connection's **Configuration** tab.
6. Paste it into a new file, `.scratch/notion-token`, with a text editor. The file holds the token and nothing else.
7. Run `chmod 600 .scratch/notion-token`.

Never type the token on a command line, put it in an environment variable, or paste it into a chat with an agent. Never let an agent open the file (see [step 8](#8-read-linear)). The script stops if it finds a token in an argument or in the environment, or a variable such as `NOTION_TOKEN`.

## 4. Write your config

1. Copy [the example](../config/notion.example.json) to `config/notion.local.json`. Git ignores the copy.
2. Set `tickets.data_source_id` and `projects.data_source_id`. In Notion, open the database's settings, then **Manage data sources**, then the `•••` menu of the data source, then **Copy data source ID**. It is not the database ID in the address.
3. Fill in `migration`. The rest of the file is for the agent playbooks, and the script ignores it.

| Key in `migration` | What it holds |
|---|---|
| `teams` | One entry for each Linear team key (the `WEB` in `WEB-12`). Each team becomes one project row. `project` is the row's name. `repo` must look like `owner/name`, even for a team with no code. `page` is `null` for a new row, or the ID of an existing row whose `Name` and `Repo` already match |
| `statuses` | `open`: Linear status name to Notion status. `closed`: the three kinds `completed`, `canceled` and `duplicate`. It must equal your table in step 5. `Ready for Agent` is never a target |
| `labels` | Linear label to `Type`, `Source` or `Workstream`. A label that is not listed is kept as a line of text on the ticket |
| `labelGroups` | Name prefixes whose labels must have a value in `labels`, or the dry run stops. `always` covers all tickets, `open` only open ones |
| `noRule` | Your answers for data with no rule. See step 9 |

The example shows the shape of each of these. Three more keys are optional, and the example leaves them out. `baseline` holds counts to compare against, such as `{ "Tickets": { "WEB": 120 } }`. `requeue` and `suggest` matter only if you run agents: `{ "labels": ["agent"], "statuses": ["Ready for Agent"] }` says which open tickets the report lists as queued, and `{ "agent": { "Route": "standard" } }` what it suggests for a label.

Write names exactly as Linear gives them. A label in a group may appear as `group › name`.

## 5. Write your table of statuses

The script checks your config against a table, so that a wrong mapping cannot slip through. Without your own table it uses the one of the first migration, which will not match yours.

Save this as `.scratch/statuses.md` and change it to your statuses. It matches the example config:

```markdown
| Linear status | Notion Status |
|---|---|
| Triage | Triage |
| Backlog | Backlog |
| Todo | Backlog |
| In Progress | In Progress |
| In Review | In Review |
| Done (completed) | Done |
| Canceled (canceled) | Canceled |
| Duplicate (duplicate) | Duplicate |
```

List every open status name of every team once. Teams that use the same name get the same target. Keep the three closed lines: the word in brackets is Linear's kind, and the script maps closed tickets by it.

## 6. Check what the token reaches

```bash
node scripts/migrate-linear.mjs reach --token-file .scratch/notion-token
```

It must say that Tickets and Projects are reached and that there is nothing else. If not, fix the access in step 3. Notion's search can miss things, so your own reading of the access list matters too.

## 7. Do a trial first

The trial makes three made-up rows in `Tickets`, with relations between them, reads each back and compares it. It shows problems with your setup before your real data is involved. It does not test project rows or their sections. Its rows have the identifiers `TRIAL-1` to `TRIAL-3`, so they cannot be mistaken for yours.

1. Copy the made-up trial tickets, and change their team `D` to one of your team keys. Here it is `WEB`:

   ```bash
   sed 's/"team": "D"/"team": "WEB"/' scripts/test/fixtures/notion-migration/trial-source.json > .scratch/trial-source.json
   ```

2. Build the trial record:

   ```bash
   node scripts/migrate-linear.mjs build --source .scratch/trial-source.json --record .scratch/trial.json --plan .scratch/statuses.md
   ```

   It prints a checksum. If it stops on a label or a status, edit your copy of the trial tickets to use yours.

3. Run the trial, with that checksum:

   ```bash
   node scripts/migrate-linear.mjs trial --token-file .scratch/notion-token --record .scratch/trial.json --checksum <checksum>
   ```

4. Look at the three rows in Notion.
5. Move them to the trash. Do not skip this: the run's closing check reports a row that is not in its record.

   ```bash
   node scripts/migrate-linear.mjs undo --token-file .scratch/notion-token --record .scratch/trial.json --checksum <checksum>
   ```

## 8. Read Linear

The script never contacts Linear. It reads files that hold the answers of Linear's MCP connector, saved as they came. The repository has no other way to export Linear.

This is the step that needs a coding agent or another MCP client. Linear's server is at `https://mcp.linear.app/mcp`, with a read-only address at `https://mcp.linear.app/mcp/readonly`. You sign in with your Linear account. [Linear's page](https://linear.app/docs/mcp) shows how to add it to a client. Use the read-only address.

Your client must write each answer to a file without the model retyping it: a small program built on an MCP library does, and so does an agent that saves long tool results to files by itself. In the first move an agent did this step.

The tool names and arguments below are those of the connector that the first move used, on 2026-12-30. Check your client's tool list. If the tools or their answers differ, `source` stops, and this guide has no other way in. The files it accepts look like this:

```json
{ "page": { "offset": 0, "count": 50, "hasMore": true }, "issues": [ ] }
{ "totalCount": 3, "page": { "offset": 0, "count": 3, "hasMore": false }, "projects": [ ] }
```

1. Print what to ask for:

   ```bash
   node scripts/migrate-linear.mjs fields
   ```

2. Call `ListTeams` to get every team, sub-teams included, with its id and key, and ask again while the answer says `hasMore`. Keep the list for step 9. **You can only read a private team's tickets if you are a member of it** ([Linear's page](https://linear.app/docs/private-teams)). An admin can see every team, private ones included, under **Settings**, **Administration**, **Teams**. Compare that list with the answer, and join each private team you want to move before you read. **Do not save this answer in `.scratch/pages/`**: `source` stops on a `.json` file there that is not a page of tickets or of projects.
3. For each team, call `ListIssues` with:
   - `view`: `{"type": "Team", "teamId": "<team id>", "facet": "all", "includeSubTeams": false}`
   - `archiveMode`: `all`
   - `limit`: 50, and `skip`: 0, then 50, 100 and so on, while the answer says `hasMore`
   - `orderBy`: `createdAt`, `orderDirection`: `ASC`
   - `select`: the `issues` object that `fields` printed
4. Call `ListProjects` with `view` `{"type": "All"}`, `limit` 50, `archiveMode` `all`, and `select` set to the `projects` object.
5. Save each answer of `ListIssues` and `ListProjects`, whole, as its own `.json` file in `.scratch/pages/`. The file names do not matter. Put nothing else in that folder.

**Keep the agent away from your token.** The token file from step 3 is already on your computer. An agent that opens it can write to your two databases, and what it reads stays in its session records and goes to the provider of its model. The same is true of the ticket text it reads. So start the agent in an empty folder outside the clone, and give it these instructions, with the full path of your clone in place of `<clone>`:

> Save each raw result of `ListIssues` and `ListProjects` as its own `.json` file in `<clone>/.scratch/pages/`. Do not retype, shorten or reformat any of it. Never open, read, copy, search or print the file `<clone>/.scratch/notion-token`, and do not open or search anything else in `<clone>`.

Give the same instructions every time an agent reads Linear again (steps 11 and 12). This is an instruction, not a lock. If the agent opened the file all the same, treat the token as seen: revoke it at once ([step 15](#15-revoke-the-token-and-clean-up)), and make a new one in step 3.

Read every team you want to keep, and list each one in `teams`. A sub-team is a team of its own here. **A team you did not read is left behind without a word**, unless a relation points into it. Then the dry run stops.

## 9. Make the dry run

The dry run writes nothing to Notion and needs no token.

1. Make one source file from the saved answers:

   ```bash
   node scripts/migrate-linear.mjs source --pages .scratch/pages --source .scratch/source.json
   ```

   It stops if a page, a field or part of a list is missing. Fix the read, not the file. If a list or a long text was cut, ask for that page again with a higher `limit` on that field: for example, add `"limit": 250` next to `"select"` under `comments` in the printed object.

   It prints the number of tickets for each team. Archived tickets are included and trashed ones are not.

   **Now check that nothing is missing.** Nothing later in this guide can find a ticket that was never read. `source` stops if a page is missing between two others, if the last page of a team still says `hasMore`, or if a list inside a ticket was cut. It cannot see a team that you did not read, or tickets that your request left out, for example with another `facet` or without `archiveMode`. So:

   1. Compare the printed teams with the `ListTeams` answer. A team that is not printed was not read, or has no tickets. Check which in Linear.
   2. List the highest ticket number you read for each team:

      ```bash
      node -e 'const t={};for(const {identifier} of require("./.scratch/source.json").tickets){const [k,n]=identifier.split("-");t[k]??={tickets:0,highest:0};t[k].tickets++;t[k].highest=Math.max(t[k].highest,+n)}console.log(t)'
      ```

      In Linear, open each team's issues, set the ordering to **Last created** ([display options](https://linear.app/docs/display-options)), and include completed and canceled ones. The number of the newest ticket must not be higher than the highest one you read.
   3. If your Linear plan has [Insights](https://linear.app/docs/insights) (Business and Enterprise), compare counts too. On the team's issues, press `Cmd/Ctrl` + `Shift` + `I`, turn on **Show archived issues**, and read the **Issue count**. Linear's page does not say whether sub-teams are counted in it.

   Neither check proves that all is there. The highest number says nothing about a hole below it, and it is normally more than the number of tickets, for instance after tickets were trashed or moved. A count does not say which ticket is missing. Without Insights, you have no total from Linear to compare with: spot-check old tickets that you know, in the list of the report (step 9.3).

2. Build the record:

   ```bash
   node scripts/migrate-linear.mjs build --source .scratch/source.json --record .scratch/record.json --plan .scratch/statuses.md
   ```

3. Read `.scratch/record.json.report.md`, all of it. It shows the counts, every ticket, what is dropped, the options you need, the tickets with files stored in Linear, and every passage of text the script changed.
4. If it says items have no rule, settle each one, then build again with a new `--record` name. A record is never written over. Use that new name in every later command. If you read Linear again, use a new empty folder for the pages and a new name for the source file, which is not written over either. You can change the ticket in Linear and read again, or add an answer to the config:

   Your answers sit under `migration`, like this:

   ```json
   "noRule": { "fields": { "ticket.estimate": "drop" }, "tags": { "u": "unwrap" }, "pullRequests": {} }
   ```

   A tag is a piece of markup that Linear puts in a text, such as `<u>` for underlined words.

   | The report says | Answer in `migration.noRule` |
   |---|---|
   | A field has no rule, such as `estimate` | `"fields": { "ticket.estimate": "drop" }`. The groups are `ticket`, `comment`, `link`, `project` and `milestone`. A project field can also be kept as a line: `{ "line": "Start date" }` |
   | A tag has no rule | `"tags": { "u": "unwrap" }`. The answers are `"unwrap"` (keep the text), `"literal"` (keep the tag as text), or `{ "link": "Video stored in Linear" }` |
   | A pull request tag has no address | `"pullRequests": { "<id from the report>": "<GitHub address>" }` |
   | A status, team, label or priority | Add it to `statuses` and your table, `teams` or `labels`, or change it in Linear |
   | A relation | Change or remove it in Linear |

5. Repeat until the build prints how to approve the record.

**A Linear project shared by several teams** stops the dry run. You can answer `"project.teams": "drop"` under `fields`, and the project is then listed under its first team only. **More than 50 Linear projects** stops at `source`.

## 10. Approve the dry run

**Do this yourself. Do not let an agent do it.** It is your signature that the report is right.

Run the command that `build` printed, in your own terminal window:

```bash
node scripts/migrate-linear.mjs approve --record .scratch/record.json --checksum <checksum>
```

Type the first 8 characters of the checksum when it asks. The approval is for this one record only.

## 11. Run the move

1. Stop any tool that edits Linear or the two Notion databases. Tell your team not to.
2. Check that Linear has not changed since you read it. Read it again, as in step 8, with the same instructions to an agent, into a new empty folder such as `.scratch/pages-again`:

   ```bash
   node scripts/migrate-linear.mjs unchanged --pages .scratch/pages-again --record .scratch/record.json --checksum <checksum>
   ```

   If something changed, make the dry run again from the new pages.

3. Start the run, and leave the computer awake:

   ```bash
   node scripts/migrate-linear.mjs run --token-file .scratch/notion-token --record .scratch/record.json --checksum <checksum>
   ```

The run makes the project rows, writes their "From Linear" sections, makes the tickets one at a time and reads each back before the next, then sets `Parent` and `Blocked by`, then checks the whole. It prints one line for each ticket.

Do not delete or move the files beside the record (`.rows.json`, `.before.json`, `.approval.json`). A restart needs them.

## 12. Check the result

1. Near the end, the run must print `Every row agrees with the record.` Read the counts above that line, and compare them with the report.
2. In Notion, count the rows where `Linear ID` is not empty. It must equal the report's total.
3. Open some tickets yourself. Take the longest one, one with a table and one with many comments, and compare with Linear.
4. Read `.scratch/record.json.formatting.json`. It lists places where only the formatting differs.
5. Read Linear once more into another new folder, as in step 8, and run `unchanged` again. If something changed during the run, make the same change to that row in Notion by hand.
6. Go through the report's list of files stored in Linear, and download what you need to a folder outside the clone, such as `~/linear-files/`. **Not into `.scratch/`**, which step 15 deletes. The script has no bulk download. The list of tickets queued in Linear matters only if you run agents: the run authorizes none.

## 13. When a run stops

A stop is not a loss. Read the whole message: it names the ticket and the first problem. **Run the same `run` command again** once the cause is fixed. It finds the rows it made by their `Linear ID` and does not make them twice. Use the same record. Do not edit the record or the files beside it.

| The message says | What to do |
|---|---|
| A ticket's property or text differs | The row stays in Notion. Either correct it by hand so that it says what `.scratch/record.json` says for that ticket, or move it to the trash and restart with `--again` and its Linear ID, as below |
| No answer from Notion, or a 429 or server error | Wait, then run again |
| `restricted_resource` while writing | Check the plan's block limit and the token's access |
| A project row with this name is there already | Rename it or move it to the trash, after you check that it is not yours to keep |
| Two or more rows have one `Linear ID` | Decide which to keep, and trash the others |
| The token reaches something outside | Remove that access |
| "The check after the run failed" | The rows are written. Read each line and check it in Notion. A row or page you made during the run shows here |

```bash
node scripts/migrate-linear.mjs run --token-file .scratch/notion-token --record .scratch/record.json --checksum <checksum> --again <Linear ID>
```

`--again` is only for a row that you moved to the trash. For several tickets, repeat `--again <Linear ID>` in the same command.

If the difference comes from a form of Notion's that the script does not know, the script needs a fix, which you can report in the repository's issues. Do not change the record to make the row pass. A fix in `scripts/migration/source.mjs`, `record.mjs` or `body.mjs` cancels your approval: then undo, which still accepts the old record, and start again from step 9. A fix elsewhere keeps it.

## 14. Undo

```bash
node scripts/migrate-linear.mjs undo --token-file .scratch/notion-token --record .scratch/record.json --checksum <checksum>
```

It moves the rows of this record to the trash, and tells you what to remove by hand on the project rows: new rows to trash, and "From Linear" sections to delete. It refuses if a row is `Authorized`. Rows with a `Linear ID` that is not in the record are left and named. Read [what cannot be undone](#before-you-start-what-cannot-be-undone) first. Linear is unchanged.

## 15. Revoke the token and clean up

Do this when you have checked the result and need no restart and no undo. **If the token may have been seen, do it at once.** A new connection with the same access can later run or undo with the same record, as long as you have not deleted that record.

1. If agents worked near the token, search their saved sessions for it. Give the folders where your tools keep them:

   ```bash
   node scripts/migrate-linear.mjs sessions --token-file .scratch/notion-token --in <folder> --in <another folder>
   ```

2. In Notion's developer portal, delete the connection or replace its token. **You** do this.
3. Confirm that Notion now refuses it:

   ```bash
   node scripts/migrate-linear.mjs revoked --token-file .scratch/notion-token
   ```

4. Delete `.scratch/notion-token`.
5. Last, delete `.scratch/`. The pages, the source, the record and the report hold the full text of your tickets. **Once it is deleted, you cannot undo or restart the move**, because the record is gone. Before you delete it, look through it and move out any file of your own, such as a download.

## What the first real run showed

- **459 tickets took about 16 minutes**, in two starts, on 2026-12-30.
- **Do a trial first.** Notion can damage text without reporting an error.
- **Notion returns a link with inline code in its text as several neighboring links** with the same address. This stopped the run once, at ticket 167, and the comparison now reads them as one.
- **From API version 2026-12-01, a query returns only titles** unless it names the properties it wants. The script's closing check did not name them, so it found no `Linear ID` on any row, though the rows were right. It was fixed afterwards. **The fixed closing check, and reading a relation with more than 25 entries, were tested against a stand-in for Notion and not yet in a live run.** So do the checks in step 12 yourself.
- **Notion changes some plain text.** A file name such as `notes.md` can become a link, and `__init__` can lose its underscores. The script writes such things as inline code first.
- **Notion's GitHub connection adds a page for each new pull request** while you work, if you use it. The script lists these apart from faults. It knows them by a relation on `Tickets` named `GitHub Pull Requests`.
- **Files stored in Linear are linked, not copied.**

The design and the record of that move are in [the migration plan](migration-plan.md). Where the plan and the script differ, the script is right.
