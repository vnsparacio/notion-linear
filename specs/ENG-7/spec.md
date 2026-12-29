# ENG-7: a finished ticket does not read as Dispatchable

## Spec

> Owner's test: could two reasonable engineers build different things?

- **User**: the owner, reading `Dispatchable` or filtering a view on it. Later, the [Symphony adapter](../../docs/symphony-notion-adapter.md), which reads it as the gate.
- **Problem**: the formula has no condition on a finished status ([D20](../../docs/decisions.md#d20-the-notion-pilot-passed)).
- **Current behavior**: true when `Authorized` is ticked, `Runner` and `Route` are an [allowed pair](../../docs/schema.md#dispatch-gate), and either `Open blockers` is 0 or `Status` is not Ready for Agent. Observed on 2026-12-29 with a rows-mode query filtered on the formula being true: it returned ENG-4 and ENG-6, both Done, along with tickets in Ready for Agent, In Progress and In Review. By the formula text, an authorized Backlog ticket with an open blocker also reads true.
- **Desired outcome**: `Dispatchable` is true only for a ticket a worker may be started on or is working.

| Group, as this spec uses it | Status | `Authorized`, allowed pair, `Open blockers` 0 | Same, with an open blocker |
| --- | --- | --- | --- |
| Waiting to start | Ready for Agent | true | false |
| Waiting to start | Triage, Watch, Backlog | false (D2) | false (D2) |
| In progress | In Progress, Rework | true | true |
| In progress | In Review, Merging | false (D1) | false (D1) |
| Complete | Done, Canceled, Duplicate | false | false |

  Without the tick, or with any other pair or an empty value, the result is false in every status, as now.

- **Non-goals**: unticking `Authorized` on finished tickets; changing which tickets the queue query returns; changing views; the `Open blockers` formula.
- **Examples**: ENG-4 is Done with `Authorized` still ticked: it reads false. A Rework ticket with a reopened blocker reads true, so its fix round is not stopped.
- **Failure states**: a status added to the schema later reads false until the formula names it. If the formula and the queue query drift apart, `/dispatch` follows the query and the adapter follows the formula.
- **Decisions**: the owner answered all three in the session on 2026-12-29. The table and the checks state the answered behavior.

| Id | Question | Options and cost | Recommendation | Decision |
| --- | --- | --- | --- | --- |
| D1 | Are In Review and Merging dispatchable? | **No**: matches the queue query, which takes neither; the adapter profile lists Merging as active and has to drop it. **Yes**: smaller change, but a ticket waiting for the owner, or being merged, reads as open to a worker | No | No. The owner, in the session, 2026-12-29 |
| D2 | Are Triage, Watch and Backlog dispatchable when ticked and paired? The ticket does not ask for this to change | **No**: the formula names the three statuses the queue takes, one rule for all. **Yes**: only finished and review statuses are excluded, and a blocked Backlog ticket still reads true | No | No. The owner, in the session, 2026-12-29 |
| D3 | Who changes the live formula? It is a schema change in the owner's workspace | **The owner**, pasting the text below in the Notion app: a manual step. **An agent**, through the connector's data source update: no manual step, but a mistake can damage other properties | The owner | An agent, through the connector, on the owner's word in a session; it then reads the formula text back and checks every row of the results table through a rows-mode query filtered on the formula's result. The planner recommended the owner; the owner chose the agent. The owner, in the session, 2026-12-29 |

## Design

> Owner's test: which component owns this? What breaks for old clients? What new dependency is accepted?

- **State owner**: the `Dispatchable` formula on the Tickets data source. The other places below are copies of its rule.
- **Interfaces**: the implementation changes these together.

| Place | Change |
| --- | --- |
| 1. The live formula in Notion | The text below. An agent writes it through the connector's data source update, on the owner's word in a session (D3) |
| 2. Its text in [docs/schema.md](../../docs/schema.md#dispatch-gate) | The same text, and the sentence after it about blockers |
| 3. The queue query in [docs/playbooks/tracker.md](../../docs/playbooks/tracker.md#queue) | No SQL change: it already takes Ready for Agent, Rework and In Progress. The paragraph that calls the status filter the queue's own, not the formula's, is corrected |
| Also: `dispatchable()` in `control-room/blocks/control-room/src/model.ts` | A copy the ticket does not name. Same status rule, with tests |
| Also: [docs/symphony-notion-adapter.md](../../docs/symphony-notion-adapter.md) | Drop Merging from `active_states` (D1) |
| Also: the gate in [docs/workflow.md](../../docs/workflow.md) and [docs/architecture.md](../../docs/architecture.md) | Add the status condition |

```
Dispatchable =
  prop("Authorized") and
  (((prop("Runner") == "Claude" or prop("Runner") == "Codex") and
    (prop("Route") == "standard" or prop("Route") == "deep")) or
   (prop("Runner") == "Local" and
    (prop("Route") == "pi" or prop("Route") == "swift"))) and
  ((prop("Status") == "Ready for Agent" and prop("Open blockers") == 0) or
   prop("Status") == "In Progress" or
   prop("Status") == "Rework")
```

- **Changing the live formula** (D3): the worker of the implementation ticket waits for the owner's word in a session, then updates the formula through the connector. It reads the formula text back and compares it with `docs/schema.md`, then checks every row of the results table, including the rule below it, through a rows-mode query filtered on the formula's result.
- **Data flow**: unchanged.
- **Constraints**: the results in the table above (binding); every place listed changes in one ticket (binding); the live formula is changed and verified as under Changing the live formula (binding); the formula is written as above (preference: an equivalent expression with the same results is fine).
- **Alternatives**: exclude only the complete group, `and prop("Status") != "Done"` and so on. It is the narrowest fix, and the owner's answers to D1 and D2 rule it out. Unticking `Authorized` on merge is rejected: the gate belongs to the owner.
- **Trade-offs**: the formula now repeats the queue's status list, so a new working status needs both.
- **Rollback**: an agent writes back the previous formula, which is the text now in `docs/schema.md`, by the same route as D3, reads it back, and the pull request is reverted.

## Checks

> Owner's test: would each check fail on a plausible wrong implementation? What still needs judgment?

Ids are permanent. Never renumber or reuse one. "Ticked and paired" means `Authorized` ticked with an allowed pair. For F1 to F6 the result is the live formula's, read by the worker through a rows-mode query filtered on the formula's result, and `dispatchable()` in the control room gives the same in a unit test. Agents do not set the gate, so the owner sets up the rows the worker cannot find among real tickets, on a throwaway ticket.

| Id | Input | Expected output | Wrong version it catches | Evidence type | Owner |
| --- | --- | --- | --- | --- | --- |
| F1 | Ready for Agent, ticked and paired, without and with an open blocker | true, then false | Blockers no longer checked | unit test, throwaway ticket | worker, owner |
| F2 | In Progress and Rework, ticked and paired, with an open blocker | true | Blockers applied to started work; Rework left out | unit test, throwaway ticket | worker, owner |
| F3 | In Review and Merging, ticked and paired | false | Only the complete group excluded | unit test, throwaway ticket | worker, owner |
| F4 | Done, Canceled and Duplicate, ticked and paired | false. ENG-4 and ENG-6 no longer appear in a rows-mode query for true | Only Done excluded | unit test, rows-mode query, throwaway ticket | worker, owner |
| F5 | Triage, Watch and Backlog, ticked and paired, with and without an open blocker | false | Only review and complete statuses excluded | unit test, throwaway ticket | worker, owner |
| F7 | The merged pull request and the live formula | Every place in the Design table states the same rule, and the text in `docs/schema.md` is the live formula | Only Notion changed, or only the docs | review of the diff; the formula text the worker read back, recorded in the pull request | worker, reviewer |
| F8 | The queue query, run before and after the formula change with no ticket edited between | The same rows | A change to the query's statuses; ticket properties edited to get the result | the two query results | worker |

Negative cases:

| Id | Input | Expected output | Wrong version it catches | Evidence type | Owner |
| --- | --- | --- | --- | --- | --- |
| F6 | In Progress, `Authorized` unticked; then ticked with `Route` empty; then `Runner` Claude with `Route` pi | false each time | A status clause joined with `or` outside the gate | unit test, throwaway ticket | worker, owner |

- **Needs judgment**: whether the corrected paragraph in `tracker.md` still says plainly what the query adds to the formula (the repo and runner filters, and reading `Writer`).

## Plan

> Owner's test: can it be reversed? Which choices may the worker make?

- **Work order**: one implementation ticket. (1) Tests for `dispatchable()`, F1 to F6, failing first. (2) `model.ts`. (3) The documents, F7. (4) Run the queue query, on the owner's word in a session, change the formula through the connector, read its text back, run the queue query again, F8. (5) Check every row of the results table through rows-mode queries filtered on the formula's result, F1 to F6, with the owner setting up the rows no real ticket covers. (6) Record the formula text read back and compare the places, F7.
- **Write boundaries**: `control-room/`, `docs/schema.md`, `docs/playbooks/tracker.md`, `docs/symphony-notion-adapter.md`, `docs/workflow.md`, `docs/architecture.md`, and the one formula in Notion.
- **Dependencies**: none new. The ENG-15 spec, still an open pull request when this was written, states the current rule in its F10 ("passes only if") and binds `model.ts`, `schema.md` and the query to change together. F10 stays true under this spec but is no longer the whole rule; the status condition comes from here. If an approved revision of it says more, this conflicts and the worker stops.
- **Preferred method**: the worker may choose the test layout and the wording of the documents.
- **Risk**: low. `/dispatch` uses the query, not the formula. A wrong formula misleads views and, later, the adapter.
- **Validation commands**: `npm test` and `npm run check` in `control-room/`, `node scripts/check-links.mjs`, and the ID search in `AGENTS.md`.
- **Release plan**: the owner merges the implementation pull request after the formula has been changed and F1 to F8 are recorded.
