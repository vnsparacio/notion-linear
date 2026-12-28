# Design: <what changes>

> Owner's test: which component owns this? What breaks for old clients? What new dependency is accepted?

## State owner

The one component that holds the truth, and who only reads it.

## Interfaces

What is added, changed or removed: endpoints, functions, files, events. For each change, what an old client sees. Write "none" if nothing changes.

## Data flow

From the user's action to the result, in order.

## Constraints

Mark every line. A binding item must hold in the merged code. A preference may be replaced by something simpler, with the reason in the pull request.

| Item | Binding or preference | Why |
| --- | --- | --- |
| <item> | Binding | <reason> |
| <item> | Preference | <reason> |

New dependencies: <name and reason>, or "none".

## Alternatives

What else was considered, and why it lost.

## Trade-offs

What this design gives up.

## Rollback

How to undo it, and what happens to data written in the meantime.
