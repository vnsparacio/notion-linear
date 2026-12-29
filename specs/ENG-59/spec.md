# ENG-59: an activity timeline on a ticket

> Owner's test: could two reasonable engineers read this and build different things? Decide the disputed case now, under Decisions.

The owner has answered all nine [decisions](#decisions), and the text below follows the answers. Whether to approve this spec is still the owner's to decide, by merging it.

## User

The owner, on a ticket's page in Notion, asking "what happened here, and in what order?"

## Problem

No place on the ticket answers that. Each property holds only its latest value, so the steps in between are gone from view.

## Current behavior

Checked on 2026-12-29, on `main` at `77ed7b2`, in the live Tickets database, in Notion's documentation and in `@notionhq/custom-blocks` 0.10.3.

- `Status`, `Agent status`, `Checks` and `PR status` are overwritten. The Workpad is updated in place. Comments are Notion's own, on the page.
- The ticket header is a module in the layout of every ticket page. It is read only, with a verdict, an evidence table and a run panel.
- `specs/ENG-17` lists a history of tallies or status lines as a non-goal. That limited what ENG-17 built; it does not forbid a later spec.

**One sentence in the ticket was overtaken.** It says that the header trial failed, so a layout module is not a safe place for the timeline. A second trial passed later that day. With read access on the Tickets data source and `network.fetch` on `https://github.com`, and nothing on the containing page, the owner saw the header on tickets never approved before, with no further prompt. The source is the dispatcher's account; `control-room/README.md` says the same, and the grants in `control-room/src/index.ts` match. So a layout module is possible again, **under those grants only**.

### Can page history be read?

By the connector, yes. By a custom block, no way was found.

| Tried on 2026-12-29 | What came back |
| --- | --- |
| Connector, `notion-get-version-changes` on ENG-37, 15:55 to 17:25 UTC, its whole life | One record for all properties, with only their final values, and one record for each block of the body. **None of the statuses it passed through is in it** |
| The same, 16:43 to 16:49 | `Status` from Ready for Agent to In Progress, `Attempts`, `Branch` and the claim, before and after. One pair of times for all of them, 16:43:24 and 16:48:53. Two contributors, Claude through the connector and GitHub, without saying which changed what |
| The same, 16:49:20 to 17:25 | `Status` from In Progress to Done. Nothing shows whether it was In Review in between |
| The same, 16:51:40 to 17:20 | The merge on its own: `Status` from In Progress to Done at 17:01:25, by "GitHub (Workspace)", with no account |
| The same on ENG-59, 19:41:30 to 19:42:30, one single edit | `Authorized` ticked, `Runner`, `Route` and `Status` set, at 19:42:03, by the owner's account through the connector |
| Connector, `notion-get-comments` on ENG-37, resolved ones included | The call works. The ticket has no comments |
| Notion's documentation of [the history tools](https://developers.notion.com/guides/mcp/tools-comments-reference.md) | They need edit access to the page, and reach back only as far as the plan keeps history. That is [90 days on Business](https://www.notion.com/help/duplicate-delete-and-restore-content) |
| `npx ntn api ls` (0.23.38), the list of public API endpoints | Pages, comments and views. No endpoint for history or versions |
| The SDK's type declarations and bundled documentation, searched for history, versions, activity and comments | No call for any of them. "Snapshot" there means the current value |

**Is it enough? Not alone.** History gives the net difference between two moments, not a list of events. Finding each step means asking again for smaller and smaller windows. It names an account and an app, not whose decision it was: agents and the owner share one account. And only an agent can read it, so something has to copy it to where the owner looks. It is good at one thing: saying what changed since a known moment, and through which app.

`notion-view-version` reads a whole page at one past moment. It was not tried, since it has the same limits.

## Desired outcome

Each ticket has one more text property, `Activity`: a list of events, one line each. The header shows it as a timeline.

### What is in it

| Kind | An event | Written by |
| --- | --- | --- |
| `gate` | Authorized or not, with `Runner` and `Route` | Whoever notices it (below) |
| `status` | `Status` changed | Whoever changed it, or whoever notices |
| `run` | A run claimed the ticket, or released it and why: handed off, stopped, blocked | The worker |
| `checks` | The tally at hand-off | The worker |
| `pr` | The pull request was opened; its head, CI, review or next step changed; it was merged or closed | The worker for opened, the dispatcher for the rest |
| `comment` | Somebody commented, on the ticket or the pull request. Never the text (D5) | The worker that reads it |

Not in it: edits of the ticket's text or Workpad, the agent's progress lines, and changes to planning properties such as `Priority`.

### The form of a line

`<UTC time to the minute> | <actor> | <kind> | <text>`

```
2026-12-29T19:42Z | connector | gate | Authorized: yes, Claude / deep
2026-12-29T19:42Z | connector | status | Backlog > Ready for Agent
2026-12-29T19:43Z | claude | run | claimed, attempt 1
2026-12-29T19:43Z | claude | status | Ready for Agent > In Progress
```

- **Actor** is one of `owner account`, `connector`, `claude`, `codex`, `dispatcher`, `GitHub` or `unknown`. A run names itself. The others come from page history: `owner account` is an edit in Notion or in the control room, `connector` is a session through the connector that did not log its own change.
- **An actor is not a decision.** `connector | gate` says how the box was ticked, not who decided it.
- **Time** is when it happened, if known. For a `pr` line it is when the dispatcher read GitHub.
- **No outside text.** No text from a comment, a pull request title, a branch or a file name is copied into a line. A pull request appears by its number and commit. A reason that concerns a file does not name it; the Workpad does.
- New lines go at the end. Nobody edits an old line.

### How changes by others get in

The owner and GitHub change tickets without writing lines. The next agent to write fills the gap: the worker when it claims, and the dispatcher on each run. It compares `Status`, `Authorized`, `Runner` and `Route` with the last lines about them. If one differs, it reads page history from the last line until now, and adds a line with the time and actor found there. If they agree, it does not call for history. A step that was undone or passed over between two looks is therefore missing.

A merge sets Done through GitHub, and the ticket then leaves the queue. So the dispatcher also looks at tickets that closed without a closing line.

### Where it is shown

A last part of the ticket header, "Activity", below the run panel. Newest first, five events, then "Show all 23". Each row has the time ("3h ago", with the full time on hover), the actor and the sentence.

## Non-goals

- Building it here, and bringing Linear's own history across (ENG-57).
- Proof. Lines are what agents wrote. GitHub and Notion's page history remain the evidence, and no line authorizes or clears anything.
- A feed over all tickets.
- Tickets worked through Symphony: its adapter does not write `Activity`, as with `Checks` (NL-49). The dispatcher's lines still appear.
- Any new access for the header, or any write by it.

## Examples

- **A ticket from filing to merge.** Shown newest first: "GitHub: In Review to Done", "dispatcher: PR #73 at a8f0283, CI passed, review passed", "claude: checks 2/3 at a8f0283", "claude: opened PR #73", "claude: claimed, attempt 1", and "Show all 9".
- **The owner sends it back.** The owner sets Rework in Notion. Nothing appears at once. The next worker claims, reads history, and adds "owner account: In Review to Rework" with the time of the owner's edit, then its own "claimed, attempt 2".
- **The owner comments, then sends it back.** The worker adds "owner account: commented on the ticket", with the comment's time. The text stays in the comment.

## Failure states

- **Nothing logged.** "No activity recorded yet."
- **The column is not mapped.** The part says "Activity is not connected." The rest of the header works as before.
- **A line does not fit the form.** It is shown as raw text in its place, and the others are not affected.
- **Page history cannot be read**, for lack of edit access or past the plan's limit. The agent adds the change with actor `unknown` and the time it noticed, marked "noticed". Its own work goes on.
- **Several changes between two looks.** Only the net change is logged. If history names more than one actor, the actor is `unknown`.
- **The write fails.** The line is part of the call it describes, so neither is saved, and the agent handles it as it does today.
- **No agent runs.** Nothing new appears, and the owner's own changes wait for the next run.
- **More than 100 lines.** The oldest are dropped, and the first line says how many (D9).

## Decisions

The owner answered all nine in the session on 2026-12-29. "Recommended" marks what the planner advised.

| Disputed case | Options | Decision | Decided by |
| --- | --- | --- | --- |
| **D1.** Where the events come from | (a) Agents write a line as they act, and fill in others' changes from page history. No new service. Costs playbook steps that an agent can forget, and the gaps described above. (b) Page history alone, copied by an agent. No line to remember, but steps in between are lost, and each ticket needs many calls. (c) A Worker that receives Notion's webhooks. Catches nearly every change within minutes, but adds a service and a stored API token, and an event names the property without its values. (d) A Notion database automation that adds a row for each change. No code, but the owner builds it by hand, it needs a log database (D2 b), and whether it reacts to the connector's edits was not found in the documentation. Recommended: (a) | **(a).** Agents write a line as they act, and fill in others' changes from page history | The owner, in the session, 2026-12-29 |
| **D2.** Where they are kept | (a) A text property on the ticket. Written in the same call as the change, no new database, no new access for the header. Costs a long text column, which holds a limited number of lines (D9). (b) A separate Activity database, one row for each event. Can be sorted and filtered over all tickets, and two writers cannot overwrite each other. Costs a third database, a page for every event, perhaps hundreds a day, a second call for each event, and a new grant for the header, which has to be tried again on several tickets. (c) A section in the ticket's body. Easy to read without a block, but a block cannot read it, and edits to it can fail to match. Recommended: (a) | **(a).** One text property, `Activity`, on the ticket | The owner, in the session, 2026-12-29 |
| **D3.** Where it is shown | (a) In the ticket header. On the ticket, no new block or access. Costs height at the top of every ticket. (b) Only the raw property, among the others. Nothing to build, hard to read. (c) In the control room. Room for it, but not on the ticket. In Linear it is below the text. Whether a module can go there in Notion was not tried. Recommended: (a) | **(a).** In the ticket header, with the access it has today | The owner, in the session, 2026-12-29 |
| **D4.** The owner's own changes | (a) Filled in at the next agent run, from page history. Late, and a change that was undone is missed. (b) The control room writes a line with each of its buttons. At once, but only for its buttons; it amends ENG-15, ENG-16 and ENG-18, whose writes are fixed, and ENG-43 and ENG-44 are pinned to the first two. (c) Left out. Simplest, but then the authorization is not in the timeline. Recommended: (a) | **(a).** Filled in at the next agent run, from page history | The owner, in the session, 2026-12-29 |
| **D5.** Comments, which the ticket asks for | (a) A line that somebody commented and when, without the text, added when a worker reads the comments. A comment that no worker reads never appears. (b) The text as well. Reads like Linear, but copies words that can later be edited or deleted, and lets anybody who comments on the public pull request write into the ticket. (c) Left out: Notion shows the page's comments itself. Recommended: (a) | **(a).** A line saying who commented and when, without the text | The owner, in the session, 2026-12-29 |
| **D6.** Order and length | (a) Newest first, five, then "Show all". (b) Oldest first, everything, as a story. Pushes the ticket's text far down. (c) Closed until opened. Takes one line, but costs a click every time. Recommended: (a) | **(a).** Newest first, five, then "Show all" | The owner, in the session, 2026-12-29 |
| **D7.** Tickets that exist already | (a) Their timeline starts at the first event after this is built. Closed ones stay empty. (b) Fill them from page history. Costs many calls for each ticket, gives net changes only, and history from today is gone after about 90 days. Recommended: (a) | **(a).** Timelines start from now. Nothing is filled in for earlier events | The owner, in the session, 2026-12-29 |
| **D8.** Who adds the property to the live database | (a) An agent through the connector, once the owner says so in a session, as for `Checks` and `PR status`. (b) The owner, in Notion. Recommended: (a) | **(a).** An agent adds the property through the connector, once the owner says so in a session | The owner, in the session, 2026-12-29 |
| **D9.** A very long timeline | (a) Keep the latest 100 lines and drop older ones. They are then only in page history, until that expires. (b) Keep everything. Nothing is lost, but every write sends the whole text again, and a write may one day be refused. Recommended: (a) | **(a).** The latest 100 lines are kept | The owner, in the session, 2026-12-29 |
