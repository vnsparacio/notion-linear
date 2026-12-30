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

## Added by the ENG-58 amendment: choosing a project

Follows D9 to D17 in [spec.md](spec.md#decisions-1).

- **State owner**: the `Project` relation on each ticket, and the name on the project's row. The block holds the ids of the chosen projects, in memory and in `localStorage` (D12, and D10 as the ENG-95 amendment changed it).
- **Interfaces**: `control-room/src/index.ts` gains an optional `project` column (relation) on Tickets, a data source `projects` with the one property `name` (title), and the grant `page.read` on `data_source:projects`. **After deploying, the owner connects Projects, maps `Name` and `Project`, and approves the access.** The ticket header's declaration does not change. No Notion property is added.
- **Data flow**: a second query reads the project rows. Tickets are joined to them by id in the browser. Every join of blockers uses all loaded tickets; the picker narrows what is drawn and counted afterwards.

| Item | Binding or preference | Why |
| --- | --- | --- |
| The ticket query is not filtered by project | Binding | A blocker left out counts as open |
| The new grant is read only, on the bound Projects data source. No `workspace` or `containing_page` grant, and no change to the ticket header's grants | Binding | The narrowest access that gives names |
| Neither Projects nor `Project` is required for the block to work | Binding | An unconnected source must not take the queue down |
| The picker's rules are pure functions with no Notion or React import | Binding | F24 to F35 need it |
| No Notion id in the repository; the remembered id stays in the browser | Binding | The repository is public |
| The rules go in their own file, such as `projects.ts` | Preference | Keeps shared files' changes small |

New dependencies: none.

**Alternatives**: a relation alone, with no second source, has no names to show. A project filter on the server query would reach past 999 tickets, and loses blockers in other projects.

**Trade-offs**: the block can read more than it did. The picker narrows only what was loaded: past 999 tickets a project's list is partial, under the same notice as today.

**Rollback**: revert and deploy again. The only stored data is the list of ids in the browser, which nothing else reads. The owner can disconnect Projects in Data access.

## Added by the ENG-96 amendment: the picker is a dropdown

- **State owner**: `ProjectPicker.tsx` holds whether the list is open and the text of the filter, in memory. The choice stays where it is.
- **Interfaces**: none change. No column, grant or stored value is added.

| Item | Binding or preference | Why |
| --- | --- | --- |
| The rules on what is offered, ticked and remembered do not change | Binding | F54 to F57 are approved and in use |
| The entries are native checkboxes, and the control is a native button | Binding | Keys, touch and screen readers work without code of ours (F55, F63) |
| The picker stays outside the element that handles the Now view's keys | Binding | It is what keeps typing in the list from acting on a ticket (F63) |
| `#root` has a minimum height while the list is open | Binding | The SDK measures `#root`, and a floating list is not part of its height (F62) |
| The button's text and the filter are pure functions in `projects.ts` | Preference | They can be tested without a screen |

New dependencies: none.

**Alternatives**: the browser's own popover floats too, so it needs the same minimum height, and it does not close when the frame loses focus. A `<select multiple>` is a list box on a desktop and needs a modifier key to tick a second entry.

**Trade-offs**: which projects are ticked is one press further away when there are several. The button's tooltip names them, except on touch.

**Rollback**: revert and deploy again. The remembered choice has the same form in both versions.
