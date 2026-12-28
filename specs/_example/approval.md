# Approval record: export the task list to CSV

In real use this goes in the description of the spec pull request, not in a file. It is a file here only so the example is complete. It shows the record as the planner drafts it, before the owner decides.

- **Spec path and revision**: `specs/_example/` at `<full commit SHA of the PR head>`
- **Owner and decision**: product owner, `pending`
- **Mandatory constraints**: same filter and sort code as the list; same access rules as the list; formula titles neutralized on the server; no new dependency
- **Permitted choices**: a pure CSV function or an existing helper; the download's file name; internal names
- **Accepted risks**: a very large list may export slowly
- **Required checks**: F1 to F4, `npm test`, `npm run lint`, the owner's look at the button, and the reviewer's look at code reuse and dependencies
- **Merge path**: the owner merges each implementation PR after its required checks pass, step 1 before step 2
- **Unresolved questions**: none
