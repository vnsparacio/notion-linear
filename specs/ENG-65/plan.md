# Plan: a ticket's status follows its pull request

> Owner's test: can each step be reversed? Which tickets may run together? Which choices may the worker make?

The owner has answered the decisions. No ticket is created before the owner has merged this spec.

## Work order

| Step | Ticket to create | Requirements | Can run alongside | How to reverse it |
| --- | --- | --- | --- | --- |
| 1 | The status script says which ticket a pull request may move | F8, F10, F12 | Anything outside `scripts/` | Revert the PR |
| 2 | The dispatcher moves tickets whose pull request was opened outside the queue, with the rules that say so | F1, F2, F3, F4, F5, F6, F7, F9, F11, F13, F14, F15, F16, F17, F18, F19, F20, F21, F22, F23 | Nothing that edits the dispatch skill or `docs/playbooks/tracker.md` | Revert the PR |

F12 is finished in step 2, where the list of both numbers is written.

Recommended routes: `standard` for 1, `deep` for 2, because it changes who may move a status.

## Write boundaries

- Step 1: `scripts/`.
- Step 2: `AGENTS.md`, `docs/workflow.md`, `docs/playbooks/tracker.md`, `docs/schema.md`, `docs/architecture.md`, the dispatch skill, and an entry in `docs/decisions.md` for the owner's answers.
- Off limits: the queue query and the `Dispatchable` formula, who may merge or authorize, the form of `PR status`, `control-room/`, `specs/ENG-59`, and every setting in Notion.

## Dependencies

- No decision is open. The answers set these rows: D1 every id; D2 F1, F2, F3 and F14; D3 F1, F4, F13, F16, F18 and F23; D3b F1 and F19; D4 F4, F5 and F18; D5 F7; D6 F1, F3, F6, F7, F18 and F23. Changing an answer needs an amended spec.
- Step 2 needs step 1.
- Step 2 and ENG-62, which has the dispatch skill write the timeline, edit the same files. One waits for the other. If ENG-62 comes first, step 2 shows F9 live. If step 2 comes first, F9 is checked by reading, and ENG-62 covers these moves with the dispatcher's other writes.
- Step 1 and ENG-60 both work in `scripts/`, probably in different files.
- The live checks of step 2 need the owner's word for the throwaway tickets, and somebody to close their pull requests.
- Before step 2 is merged, the owner looks at Notion's auto-update settings, as [Needs judgment](checks.md#needs-judgment) says.

## Preferred method

As in the design. The worker may choose differently on: how the script reports the match, the wording of reports, and how the unauthorized rows are set out in the skill. The worker may not change anything marked binding in [design.md](design.md).

## Risk

| Risk | How likely | How it is noticed |
| --- | --- | --- |
| **To accept:** a status is out of date between dispatcher runs | Certain | By design |
| **To accept:** a ticket nobody authorized reads In Review, with no one having confirmed that it needs no spec (D4) | Now and then | The report says "no spec, not authorized" |
| **To accept:** a ticket leaves Triage or the queue because somebody opened a pull request for it | Rare | The report |
| **To accept:** an authorized ticket is already In Progress with `PR` empty, and somebody opened its pull request by hand. The dispatcher takes it for an interrupted run and may launch a worker, as today | Now and then | The worker compares the pull request with the Workpad and stops if they disagree; the dispatcher's report names the launch |
| A worker is launched on a ticket somebody works on by hand, before that pull request exists | Possible, as today | Two pull requests for one ticket |
| The dispatch skill grows harder to follow | Likely, small | The reviewer, F13 and F17 |

## Validation commands

- `node --test scripts/test/*.test.mjs`: all pass.
- `node scripts/check-links.mjs`: 0 broken links.
- The ID search in `AGENTS.md`: no Notion ID.

## Release plan

1. Merge step 1. Nothing moves yet.
2. Merge step 2. The next dispatcher run catches up every open pull request, and its report names each ticket it moved.
3. After about a week the owner says whether the board is current enough.
