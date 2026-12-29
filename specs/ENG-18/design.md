# Design: the Tickets and Waves tabs

> Owner's test: which component owns this? What breaks for old clients? What new dependency is accepted?

## State owner

The Tickets database. The block keeps the chosen tab, filters, selection and open panel in memory only; a reload resets them.

## Interfaces

- `control-room/src/index.ts`: one new column key, `workstream` (select), for the existing `Workstream` property. It is optional. **After deploying, the owner maps it in Data access**; until then F20 applies.
- `model.ts`: `Ticket` gains `workstream`. New pure rules for grouping (D3), filtering (D4), placement (D5, D6), width and depth (D7) and the workstream warning (D8), as [checks.md](checks.md) states them.
- `notion.ts`: reads `workstream`. Writes are unchanged.
- The screen gains a tab bar and two views. A Tickets row shows number, title, priority, workstream, open blockers, the blocked flag and age (D1). Tickets has bulk authorize, with one Runner and Route for all selected (D2). Nothing is removed, and there are no other clients.

## Data flow

The one live query in `App.tsx`, which has no filter, feeds all three tabs. Grouping, filtering and placement are computed in the browser. Bulk authorize writes one row at a time and the live query redraws.

## Limits designed within

- One query returns at most 999 rows, closed tickets included. Past that the lists are partial and say so (F21).
- There is no `or` filter, so filtering is done in the browser.
- Formula values cannot be read, so blockers, placement, width and depth are computed from `Blocked by`.

## Constraints

| Item | Binding or preference | Why |
| --- | --- | --- |
| The query does not leave out closed tickets | Binding | A blocker that is not loaded counts as open, so a closed one left out would hold its dependents back. F23 checks it |
| The only gate write is `gateWrite` (F16); Waves writes nothing | Binding | One definition of the owner's gate |
| Bulk authorize writes only tickets the owner selected and can see listed | Binding | The gate belongs to the owner |
| Open blockers come from `openBlockers` | Binding | It must agree with the Now view |
| No Notion ID in the repository | Binding | The repository is public |
| Placement, grouping and filtering are pure functions with no Notion or React import | Binding | Every automated check above needs it |
| New rules and views go in their own files, such as `tickets.ts` and `waves.ts` | Preference | The two tabs can then be built at once |

New dependencies: none.

## Alternatives

- One query per status, to get past 999 rows: more moving parts, and blockers still need every ticket. Not needed at the current size.
- A Notion board or table view instead of a Tickets tab: it cannot authorize in one write or show dependency columns.
- A drawn dependency graph for Waves: it needs a new dependency or much layout code. Three columns answer what can start.

## Trade-offs

Waves shows how far a ticket is from starting, not which chain it is on. Beyond one round, everything is just "Later".

## Rollback

Revert the implementation pull requests and deploy again. The block stores no data. Tickets authorized in bulk stay authorized; the owner unticks them by hand.
