# Control room

A Notion custom block for the owner of the Tickets database: one queue of
decisions (answer a blocked agent, merge, authorize, triage), the tickets in
progress, and the queue waiting for a worker.

It is a spike. It covers the Now view, the one-click gate, a tab bar with a
Tickets list and a Waves view, a project picker, and the
[ticket header](#ticket-header). The project header is not built.

## What it reads and writes

The block is bound to the Tickets database, and to the Projects database for its
names, in Notion's **Data access** settings.
It refers to columns by the keys in `src/index.ts`, so no Notion ID is in this
repository.

- **Tabs:** Now (shown first), Tickets and Waves.
  Tickets lists every ticket, grouped by status, with Show, Workstream,
  Priority and Runner filters. Its only write is bulk authorize: two or more
  unauthorized, unblocked Backlog tickets, one Runner and Route for all, the
  Authorize write below once per ticket. It stops at the first failure.
  `Workstream` is an optional column: map it in **Data access** after deploying.
- **Project**, above the tabs, narrows Now, Tickets and Waves to the projects you
  tick in the list its button opens, any number of them. The button says what is
  ticked. With more than 8 entries the list has a filter box, which hides entries
  and unticks none. `Esc`, the button or a press elsewhere closes the list. "No project" and "Unknown project" (one you cannot
  read) can be ticked too. With nothing ticked, All projects is, and ticking it
  clears the rest.
  - A blocker in another project still counts and is still named. On Waves, width
    counts the tickets shown, and depth the longest chain that ends at one.
  - On Now, the strip, Needs you, Running and Up next cover the choice only, and
    a line says how many more rows need you outside it.
  - Ticked tickets that the choice hides are unticked, and a gate open on one
    closes. An Answer or rework form on one is not shown and cannot be sent; its
    text is back when the ticket is. While anything is being written, the choice
    cannot be changed.
  - The choice is kept in this browser's `localStorage`, on this device only.
    Where the browser blocks that, each load starts at All projects. A remembered
    project that is not offered at load is applied later in the session, once it
    is offered, so the view can change by itself, unless you changed the choice
    in between.
  - It is optional. After deploying, in **Data access**, connect **Projects** and
    map its `Name`, and map `Project` under **Tickets**. Notion then asks once
    for read access to Projects. Until that is done there is no picker, every
    ticket is listed, and one line says what is missing.
- **Recommended route** is an optional column, mapped the same way. The gate on
  Now opens on it when the ticket has no `Route` that fits, and marks its button.
  It is advice: nothing is written until the owner confirms.
- **Waves** places each open ticket by what it waits for (started, can start
  now, after one merge, later) and writes nothing. The rules are in
  `blocks/control-room/src/waves.ts`.
- **Reads** every ticket through one live query (at most 999 rows) and joins
  `Blocked by` in the browser. A second live query reads the project names, and
  nothing waits for it.
- **Bulk authorize on Now:** tick two or more Authorize rows. The bar offers
  "Authorize N", and the panel is the Tickets tab's, with one difference: it
  opens on the recommended route when every ticked ticket shares it, none has
  another `Route`, and it pairs with the Runner they all have, or with Claude
  when none has one. From two ticks, the single gate is closed.
  Only one bulk authorize writes at a time: while one view's run writes, the
  other view's confirm button is disabled.
- **Authorize** writes `Authorized`, `Runner`, `Route` and `Status` (Ready for
  Agent) in one update, and offers only the pairs in `docs/schema.md`.
- **Answer**, on a blocked row, writes `Owner note` and unticks `Agent blocked`
  in one update. **Send to rework**, on a blocked or Merge row with a pull
  request, writes `Owner note` and sets `Status` to Rework in one update; its
  note may be empty. The next worker reads the note, copies it to the Workpad and
  clears it (`docs/playbooks/tracker.md`, Owner note).
  - Answer is not offered on a row the dispatcher blocked over its pull request:
    no worker would read it.
  - The ticket is read again before the write. If it changed since the form
    opened, nothing is written. If a save cannot be confirmed, the ticket is read
    once more, and the update is never repeated. The text stays in the form
    until it is saved or cancelled.
  - A note and a bulk authorize never write at the same time.
  - `Owner note` is an optional column. Until it is mapped in **Data access**,
    neither action is offered and the row says so.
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
| `Enter` | The row's action: open the Answer form, open the gate (the bulk panel with two or more ticked), open the PR, or open the ticket |
| `Space` | Open the ticket in a side peek |
| `A` | Open the gate on an Authorize row, or the bulk panel with two or more ticked |
| `R` | Open the Send to rework form, where it is offered |
| `X` | Tick or untick an Authorize row |
| `1` to `4` | On a Triage row: Backlog, Watch, Duplicate, Cancel |
| `Esc` | Close the form, the gate or the bulk panel. In a form's text box, every other key types |

## Run it

```bash
npm install
npm test          # the gate rules
npm run check     # type-check the Worker and the block
npm run dev       # local preview with the sample tickets in data/
```

`npm run dev` prints a `shellUrl`. The rows in `data/worker_tickets.json` are
sample data, and so are those in `data/worker_projects.json`. Edits made in the
preview reset on reload.

## Deploy

Needs a Business or Enterprise workspace with Workers turned on. Sign in and
check that `availability` names the workspace that holds the Engineering page:

```bash
npm install
npx ntn login
npx ntn workers availability --json
```

Without a browser, sign in with `npx ntn login --no-browser`, confirm the
printed link, then run `npx ntn login poll`.

### Update the existing worker

A checkout is linked to its worker by `control-room/workers.json`. Git ignores
that file, so a fresh clone or worktree does not have it. **Do not pass `--name`
there:** `--name` is for creating a worker, and without the link it creates a
second one with the same name. Instead, point the deploy at the `workers.json`
of the checkout that is already linked. From `control-room/` in a worktree of
that checkout:

```bash
main="$(git rev-parse --path-format=absolute --git-common-dir)/.."
npx ntn workers deploy --workers-config-file "$main/control-room/workers.json"
```

In a separate clone, give the path to the linked `workers.json` yourself. In the
linked checkout, `npx ntn workers deploy` finds the file in the current
directory.

One deploy builds and uploads both custom blocks. Run
`npx ntn workers list --json` before and after: there should be exactly one
`control-room` worker, with a later `updatedAt` after the deploy. Leave out
`--yes`, which skips the confirmation prompt for a deploy that may release
databases.

### First deploy only

Do this only when the workspace has no `control-room` worker yet:

```bash
npx ntn workers deploy --name control-room
npx ntn workers customblocks make --key controlRoom --json
```

`make` returns the URL of a custom page at the top level of Private; it has no
option to create the page under a parent. Move the page under the Engineering
page straight away, so that nothing is left at the top level. Then, in the
block's **Data access** settings, choose the Tickets and Projects databases and
map the columns. The bindings survive the move.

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
- **Activity:** the ticket's history from `Activity`, below the run panel
  (`specs/ENG-59`). Newest first by the time of each line, five rows, and the
  rest behind "Show all". Each row has its age (the full time, in UTC, on
  hover), the actor and what happened. A line that does not fit the form in
  `docs/schema.md` is shown as it is, next to the line it follows. The text of a
  line is shown as text, never as a link. Lines are data, not proof. The header
  says so when nothing is recorded, when the column is not mapped and when the
  value cannot be read.
- **Columns:** `Status`, `PR`, `PR status`, `Checks`, `Spec`, `Spec revision`,
  `Risk`, `Runner`, `Route`, `Writer`, `Agent status`, `Attempts`, `Branch` and
  `Updated`. They are found through the Tickets binding, and their values are
  read from the page the module is on. Until all are mapped, the header shows
  the strip and names the missing ones. `Activity` is optional: without it only
  its own part is missing.
- **Access:** read on Tickets, and `github.com` for the links. Add nothing on
  the page that contains the block: with that, Notion asked for approval on
  every ticket.

The owner places it in Notion once, after a deploy:

1. Choose **Customize layout** for a ticket's page.
2. Choose the `+` under the properties, then **Custom blocks**, then **Ticket
   header**.
3. In the header's **Data access** settings, map its columns, `Activity`
   included.

After these steps, in the owner's second trial, the header no longer asked for
access on each ticket. Not verified: where **Customize layout** and the **Data
access** setting are found, whether the layout has to be applied to all pages or
the Tickets database chosen by hand, and how to remove the module.

`npm run dev` lists both blocks. Its preview page is not a ticket, so the header
there says that the ticket cannot be read.
