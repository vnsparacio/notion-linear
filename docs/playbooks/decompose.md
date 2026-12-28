# Decompose `<notes, file path, or idea>`

Turn notes into well-scoped tickets in the Notion Tickets database. Notion operations are in `tracker.md`.

## Plan first, then confirm

1. Read the input, `AGENTS.md`, the project row's Vision section, and what already exists in the repo and in Tickets for this project (avoid duplicates).
2. If the work has no project row yet, propose one: name, `Repo`, summary. Create it from the Project template only after the owner agrees.
3. **Before creating anything**, propose a table: workstream, title, size (S/M/L), blocked by, recommended route. Wait for the owner's go-ahead or edits.

## Ticket rules

- One ticket is one PR an agent can finish in one session. Split anything larger.
- Workstreams are parallel lanes over disjoint files. Shared structure goes in early blocker tickets, in a `foundation` lane.
- Only real dependencies get `Blocked by`. Keep chains shallow: wide beats deep.
- Every ticket gets a `Project`, a `Type` and a `Workstream`.
- **Recommend** a route in the ticket body (`standard` by default, `deep` for cross-cutting or judgment-heavy work). Do not set `Route`, `Runner` or `Authorized`; those are the owner's.

Ticket body, with the same headings as the Ticket template:

```markdown
## Goal
What should change for the user or maintainer.

## Scope and exclusions
The behavior and files this ticket touches. Name adjacent work to leave out.

## Acceptance checks
- [ ] One observable result, or a failing case to reproduce
- [ ] The evidence the reviewer should see

## Validation
A focused test, the required CI checks, and a demo click-path if the UI changes.

## Dependencies and routing
Overlapping work, and the recommended route.
```

End the body with an empty collapsed `Workpad` section.

## Create

After approval, create the rows as described under "Follow-up ticket" in `tracker.md`, with `Source` set to `Human` when the owner asked for them. Status is Backlog. Every page's parent is the Tickets data source.

Finish with the list of ticket ids and the first wave that can run in parallel.
