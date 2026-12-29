# <Ticket id>: <small fix, in plain words>

One file for a small fix. Copy it to `specs/<ticket-id>/spec.md`. Answer every line; "none" is an answer.

## Spec

> Owner's test: could two reasonable engineers build different things?

- **User**:
- **Problem**:
- **Current behavior**:
- **Desired outcome**:
- **Non-goals**:
- **Examples**:
- **Failure states**:
- **Decisions**: <disputed case, decision, role that decided (never a name)>

## Design

> Owner's test: which component owns this? What breaks for old clients? What new dependency is accepted?

- **State owner**:
- **Interfaces**:
- **Data flow**:
- **Constraints**: <item> (binding), <item> (preference)
- **Alternatives**:
- **Trade-offs**:
- **Rollback**:

## Checks

> Owner's test: would each check fail on a plausible wrong implementation? What still needs judgment?

Ids are permanent. Never renumber or reuse one.

| Id | Input | Expected output | Wrong version it catches | Evidence type | Owner |
| --- | --- | --- | --- | --- | --- |
| F1 | <state and action> | <observable result> | <plausible mistake> | <type> | <who> |

Negative cases:

| Id | Input | Expected output | Wrong version it catches | Evidence type | Owner |
| --- | --- | --- | --- | --- | --- |
| F2 | <bad or missing input> | <clean failure> | <plausible mistake> | <type> | <who> |

- **Needs judgment**:

## Plan

> Owner's test: can it be reversed? Which choices may the worker make?

- **Work order**: <steps, each with its requirement ids>
- **Write boundaries**:
- **Dependencies**:
- **Preferred method**: <approach, and what the worker may choose>
- **Risk**:
- **Validation commands**:
- **Release plan**:
