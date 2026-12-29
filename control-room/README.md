# Control room

A Notion custom block for the owner of the Tickets database: one queue of
decisions (answer a blocked agent, merge, authorize, triage), the tickets in
progress, and the queue waiting for a worker.

It is a spike. It covers the Now view and the one-click gate, and has a tab bar
for the Tickets and Waves views, which are not built. Neither are the ticket and
project headers.

## What it reads and writes

The block is bound to the Tickets database in Notion's **Data access** settings.
It refers to columns by the keys in `src/index.ts`, so no Notion ID is in this
repository.

- **Tabs:** Now (shown first), Tickets and Waves. Only Now is built so far.
  `Workstream` is an optional column: map it in **Data access** after deploying.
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
