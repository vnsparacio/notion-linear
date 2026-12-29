# Control room

A Notion custom block for the owner of the Tickets database: one queue of
decisions (answer a blocked agent, merge, authorize, triage), the tickets in
progress, and the queue waiting for a worker.

It is a spike. It covers the Now view, the one-click gate, a tab bar with a
Tickets list and a Waves view, and the
[ticket header](#ticket-header). The project header is not built.

## What it reads and writes

The block is bound to the Tickets database in Notion's **Data access** settings.
It refers to columns by the keys in `src/index.ts`, so no Notion ID is in this
repository.

- **Tabs:** Now (shown first), Tickets and Waves.
  Tickets lists every ticket, grouped by status, with Show, Workstream,
  Priority and Runner filters. Its only write is bulk authorize: two or more
  unauthorized, unblocked Backlog tickets, one Runner and Route for all, the
  Authorize write below once per ticket. It stops at the first failure.
  `Workstream` is an optional column: map it in **Data access** after deploying.
- **Recommended route** is an optional column, mapped the same way. The gate on
  Now opens on it when the ticket has no `Route` that fits, and marks its button.
  It is advice: nothing is written until the owner confirms.
- **Waves** places each open ticket by what it waits for (started, can start
  now, after one merge, later) and writes nothing. The rules are in
  `blocks/control-room/src/waves.ts`.
- **Reads** every ticket through one live query (at most 999 rows) and joins
  `Blocked by` in the browser.
- **Authorize** writes `Authorized`, `Runner`, `Route` and `Status` (Ready for
  Agent) in one update, and offers only the pairs in `docs/schema.md`.
- **Triage** writes `Status` (Backlog, Watch, Duplicate or Canceled).
- A load that fails shows the error and a **Try again** button, which sends the
  requests again. Rows already loaded stay below it, and nothing can be written
  until a load succeeds.
- Nothing else is written. The block runs with the viewer's own access, so only
  someone who can already edit a ticket can authorize it.

A custom block cannot read formula values, page bodies or comments. The gate
rule is therefore computed in `blocks/control-room/src/model.ts`, as the queue
query in `docs/playbooks/tracker.md` does.

## Keys

Click the block first; keys reach it only while it has focus. They do nothing
unless the Now tab is chosen.

| Key | Action |
| --- | --- |
| `J` / `K`, arrows | Move through the queue |
| `Enter` | The row's action: open the gate, open the PR, or open the ticket |
| `Space` | Open the ticket in a side peek |
| `A` | Open the gate on an Authorize row |
| `1` to `4` | On a Triage row: Backlog, Watch, Duplicate, Cancel |
| `Esc` | Close the gate |

## Run it

```bash
npm install
npm test          # the gate rules
npm run check     # type-check the Worker and the block
npm run dev       # local preview with the sample tickets in data/
```

`npm run dev` prints a `shellUrl`. The rows in `data/worker_tickets.json` are
sample data; edits made in the preview reset on reload.

## Deploy

Needs a Business or Enterprise workspace with Workers turned on.

```bash
npx ntn login
npx ntn workers availability --json
npx ntn workers deploy --name control-room
npx ntn workers customblocks make --key controlRoom --json
```

`make` returns the URL of a custom page at the top level of Private; it has no
option to create the page under a parent. Move the page under the Engineering
page straight away, so that nothing is left at the top level. Then, in the
block's **Data access** settings, choose the Tickets database and map the
columns. The bindings survive the move.

Without a browser, sign in with `npx ntn login --no-browser`, confirm the
printed link, then run `npx ntn login poll`. Check that `availability` names
the workspace that holds the Engineering page before deploying.

## Ticket header

A second block, **Ticket header**, sits at the top of every ticket's page as a
module in the Tickets page layout. It shows where the ticket stands
(`specs/ENG-17`). It is read only: it has no buttons, writes nothing and never
reads GitHub. The owner acts in the control room or on the ticket's properties.

- **Strip:** Backlog, Ready for Agent, In Progress, In Review, Done. Any other
  status takes the place of one of them under its own name.
- **Verdict:** one sentence from the table in `specs/ENG-17/spec.md`. The rules
  are in `blocks/ticket-header/src/facts.ts`.
- **Evidence:** pull request, spec, checks, CI, review and risk, as the
  dispatcher and the worker last wrote them in `PR status` and `Checks`. A tally
  for an older commit is marked. During a run the evidence is dimmed, and
  nothing in it is styled as passed.
- **Run panel:** runner and route, holder, agent line, fix rounds, branch, last
  edit.
- **Columns:** `Status`, `PR`, `PR status`, `Checks`, `Spec`, `Spec revision`,
  `Risk`, `Runner`, `Route`, `Writer`, `Agent status`, `Attempts`, `Branch` and
  `Updated`. They are found through the Tickets binding, and their values are
  read from the page the module is on. Until all are mapped, the header shows
  the strip and names the missing ones.
- **Access:** read on Tickets, and `github.com` for the links. Add nothing on
  the page that contains the block: with that, Notion asked for approval on
  every ticket.

The command line cannot place a layout module, so the owner does it once, after
a deploy. Open any ticket, choose **Customize layout** in the page's `•••`
menu, add a module with the **Ticket header** custom block, and apply the layout
to all pages. Then, in the block's **Data access** settings, choose Tickets and
map the columns. To undo, remove the module in the same editor.

`npm run dev` lists both blocks. Its preview page is not a ticket, so the header
there says that the ticket cannot be read.
