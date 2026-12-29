# Decompose `<notes, file path, or idea>`

Turn notes into well-scoped tickets in the Notion Tickets database. Notion operations are in `tracker.md`.

## Plan first, then confirm

1. Read the input, `AGENTS.md`, the project row's Vision section, and what already exists in the repo and in Tickets for this project (avoid duplicates).
2. If the work has no project row yet, propose one: name, `Repo`, summary. Create it from the Project template only after the owner agrees.
3. **Before creating anything**, propose a table: workstream, title, size (S/M/L), blocked by, spec and requirement ids, recommended route. Wait for the owner's go-ahead or edits.

## Ticket rules

- One ticket is one PR an agent can finish in one session. Split anything larger.
- Workstreams are parallel lanes over disjoint files. Shared structure goes in early blocker tickets, in a `foundation` lane.
- Only real dependencies get `Blocked by`. Keep chains shallow: wide beats deep.
- Every ticket gets a `Project`, a `Type` and a `Workstream`.
- **Recommend** a route (`standard` by default, `deep` for cross-cutting or judgment-heavy work): set `Recommended route` to it, and give it with the reason in the ticket body. Do not set `Route`, `Runner` or `Authorized`; those are the owner's. There is no recommended runner.

## Spec and requirement ids

The table in [spec.md](spec.md), section 1, decides whether a change needs a spec. For a ticket, that means:

| The ticket | What it needs |
| --- | --- |
| New or changed behavior | A merged spec. A small fix may use the single-file one |
| A change that a requirement in a merged spec already covers | Cite that requirement id. No new spec |
| Mechanical, with no behavior change and no requirement that covers it | No spec. Leave `Spec` and `Spec revision` empty, and write the acceptance checks in the ticket |

**No merged spec, no implementation ticket.** If the behavior needs a spec that is missing or still in an open pull request, propose the spec ticket and stop there for that behavior.

A ticket with a spec pins it, so that every worker and reviewer reads the same text:

- The commit is the one printed by the command in spec.md, section 6. Copy all 40 characters. Never use a branch name or the head of an open pull request.
- `Spec`: `https://github.com/<owner>/<repo>/tree/<commit>/specs/<spec-ticket-id>`
- `Spec revision`: `<commit>: F1, F2`, with only the ids this ticket covers.
- Before you create the ticket, run the pin check in [work-ticket.md](work-ticket.md#pin-check) on those values.

## Ticket body

The headings are the same as in the Ticket template in Notion. Change both together. Write titles and bodies as [File names](tracker.md#file-names) says.

```markdown
## Goal
What should change for the user or maintainer.

## Scope and exclusions
The behavior and files this ticket touches. Name adjacent work to leave out.

## Acceptance checks
Pinned spec: the path of its checks and the full commit id, or "none".

- [ ] With a spec: one requirement id per line, such as F1, without restating it
- [ ] Without a spec: one observable result, or a failing case to reproduce
- [ ] The evidence the reviewer should see

## Validation
A focused test, the required CI checks, and a demo click-path if the UI changes.

## Dependencies and routing
Overlapping work, and the recommended route.

<toggle heading="h2">
Workpad
</toggle>
```

The last block is Notion's form of a collapsed heading. Leave the Workpad empty.

With a pinned spec, the Acceptance checks section looks like this. The checks are in `checks.md`, or in `spec.md` for a single-file spec:

```markdown
Pinned spec: `specs/ENG-12/checks.md` at `<full commit id>`

- [ ] F1
- [ ] F2
- [ ] The evidence the reviewer should see: each id with the check that proves it and the commit it ran on
```

## Create

After approval, create the rows as described under "Follow-up ticket" in `tracker.md`, with `Source` set to `Human` when the owner asked for them. Set `Recommended route` to the route in the approved table. Status is Backlog. Every page's parent is the Tickets data source.

Finish with the list of ticket ids and the first wave that can run in parallel.
