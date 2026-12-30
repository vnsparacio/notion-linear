# Decisions

Newest at the bottom. Each entry says what was decided, why, and what would change it.

## 2026-12-28

### D1. One hub page and two databases

Everything lives under a single Engineering page: a Projects database and a Tickets database, linked by a relation. Project docs go inside the project's row; workpads go inside the ticket's row.

Why: the hard constraint is no sidebar clutter. Database rows do not appear in the sidebar.

### D2. One Tickets database for all projects, one ID prefix

Not a database per project. Each project gets a filtered board through the Project template.

Why: per-project databases multiply sidebar entries, let schemas drift, and make cross-project views ("everything waiting on me") impossible. Cost: Notion allows one unique-ID prefix per database, so every ticket is `ENG-n` instead of a prefix per repo.

### D3. The dispatch gate is a set of properties and one formula

`Authorized` (checkbox), `Runner` and `Route` (single-selects), and a `Dispatchable` formula that also accounts for blockers.

Why: single-selects enforce "exactly one" by type. One formula means the Claude dispatcher and the Symphony adapter read the same rule instead of each re-deriving it.

### D4. One status set for every project

Triage, Watch, Backlog, Ready for Agent, In Progress, Rework, In Review, Merging, Done, Canceled, Duplicate. In Review means finished and waiting for the owner ([D19](#d19-in-review-means-finished-not-cleared-to-merge); it first meant merge-ready), and Done means merged.

Why: the Linear teams had drifted into slightly different sets (In Review and Human Review meant the same thing).

### D5. Workpads live in the ticket body

No page per plan, per diff or per run.

Why: clutter. The official Notion plugin for Claude Code generates a page per code change, which is the failure mode this design exists to avoid.

### D6. Assignee is for humans; the database is not a Notion "tasks" database

Agents record themselves in `Runner` and `Agent status`. Tickets uses a custom schema.

Why: assigning agent work to the owner would flood the owner's personal task list. A custom schema keeps every property under explicit control. It can be converted to a tasks database later in the Notion app if wanted.

### D7. Symphony gets a Notion adapter on the upstream tracker boundary

Why: upstream Symphony already has a pluggable tracker with five adapters, and the contract is two reads plus an optional tool. A fork that separates the orchestrator from Linear was considered and is not needed. Profile: [symphony-notion-adapter.md](symphony-notion-adapter.md).

### D8. Dispatch by polling

Symphony polls natively. The Claude dispatcher keeps its 10-minute loop.

Why: Notion webhook actions need a public endpoint, send properties only, and pause the automation when a call fails. Polling one filtered view is cheaper and has no moving parts.

### D9. A blocked agent records the reason and stops

It ticks `Agent blocked`, writes one line in `Agent status`, and ends.

Why: waiting inside an agent is the most expensive thing an agent can do. The official plugin polls for a reply every 10 seconds; that is not copied.

### D10. Linear stays the tracker for this project until the pilot passes

The Notion databases hold two seed tickets that exercise the schema. Work on this project is authorized and dispatched from Linear until a ticket has gone end to end in Notion.

### D11. Notion IDs stay out of this repository

This repository is public. Page and data source IDs go in a git-ignored `config/notion.local.json`.

### D12. The Symphony adapter lives on the owner's fork

Decided by the owner on 2026-12-28. The Notion adapter is kept on the owner's fork of Symphony. It may be offered upstream once it works; nothing is opened against the upstream repository. This refines [D7](#d7-symphony-gets-a-notion-adapter-on-the-upstream-tracker-boundary): the adapter still implements the upstream tracker boundary; D12 is only about where its code is hosted.

Why: it has not yet run against a live Notion, so there is nothing proven to offer.

What would change it: the owner deciding to offer it upstream after it works.

### D13. This project is dispatched from Linear until the Notion pilot passes

Decided by the owner on 2026-12-28, adding to D10. This repo's own work is dispatched from Linear, as `NL-n` tickets. Dispatch from Notion starts with the pilot, at one worker, not with several workers at once. `/dispatch` enforces this: it reads this log on `main` on every run and keeps at most 1 worker running, even if given a higher cap, until it finds a heading in exactly this form, with any number: `### D<n>. The Notion pilot passed`. Whoever records a pass uses that heading; no other wording lifts the cap. (Ended by [D20](#d20-the-notion-pilot-passed) and NL-42: the pilot passed, so the one-worker limit no longer applies, and NL-42 removed the check from `/dispatch`, which no longer reads this log to set its cap.)

Why: the Notion path has not been run end to end, and one worker keeps a fault in it to one ticket.

What would change it: the pilot passing, which moves dispatch to Notion and allows more than one worker.

### D14. Do not stack pull requests

Decided by the owner on 2026-12-28. Each ticket branches from `main`. A real dependency is a blocker link, and the dependent ticket waits for the merge.

Why: a stacked PR was merged into its base branch instead of `main` because the base branch still existed, and its work had to be carried over by a third PR.

What would change it: a merge setup that reliably retargets a stacked PR to `main` before it can be merged, and that has been seen to work here.

### D15. Spec-driven review is the direction for review at scale

Decided by the owner on 2026-12-28, as a direction: the owner reviews the spec before work starts, implementations get automated checks and an independent review, and the owner reads code where risk, conflicting evidence or an audit calls for it. Merge authority stays with the owner until an explicit policy decision. [D21](#d21-a-session-may-merge-a-pull-request-that-the-owner-names) is a narrow one: a session may carry out a merge, and the owner still decides each one.

Still proposed: how this works in practice. No rule yet says which changes the owner may merge without reading the code, and no audit is defined.

Why: with agents working in parallel, reading every diff in full does not scale with the number of pull requests.

What would change it: an explicit policy decision by the owner on merge authority, or evidence that the checks and independent review miss faults the owner would have caught.

### D16. Wave work is cut wide, not deep

Decided by the owner on 2026-12-28. Tickets in a wave are cut so that many can start at once, with dependency chains kept short.

Why: the first decomposition produced two chains and at most two startable tickets.

What would change it: work whose steps really do depend on each other, or wide waves costing more in merge conflicts and rework than they save.

### D17. A `Local` runner, and `Runner` and `Route` must be an allowed pair

Specified in NL-13 and merged in pull request #10 on 2026-12-28. This refines [D3](#d3-the-dispatch-gate-is-a-set-of-properties-and-one-formula): the gate is still a set of properties and one formula, but `Dispatchable` now checks the combination of `Runner` and `Route`, not only that both are set.

- `Runner` gains `Local`, for work run on the owner's local models. `Route` gains `pi` and `swift`, for that runner only.
- Claude and Codex pair with `standard` or `deep`. Local pairs with `pi` or `swift`. An empty value or any other combination is not dispatchable. The formula is in [schema.md](schema.md#dispatch-gate).

Why: the owner's reason is not recorded in NL-13 or the pull request; to be confirmed by the owner. What the review of the pull request did record is the effect of a mismatch: `/dispatch` maps only `standard` and `deep` to a model, so a Claude ticket routed `pi` or `swift` would have no model to run on.

What would change it: not recorded either. Proposed, pending the owner: a new runner or route, or a route shared between Local and the other runners, would need the allowed pairs and the formula changed together.

### D18. The dispatcher may set Done, only for a merged pull request

Decided by the owner on 2026-12-29, recorded on NL-21. This is the one exception to "agents never move a ticket to Done", stated in `AGENTS.md`, Workflow rules. Every other agent still never does.

Why: `AGENTS.md` said that no agent sets Done, while `docs/workflow.md` and the dispatch skill had the dispatcher do it. The owner's reason for keeping the exception is not recorded.

What would change it: not recorded.

### D19. In Review means finished, not cleared to merge

Decided by the owner on 2026-12-29, recorded on NL-46. A finished pull request whose only open reason is changed code with no risk class (`risk-unclassified:`) moves to In Review, like one that only touches files the owner inspects. This changes [D4](#d4-one-status-set-for-every-project), where In Review meant merge-ready. The owner still inspects the paths and merges.

Why: most code has no risk class, so a finished and passing pull request would otherwise stay in In Progress.

What would change it: not recorded.

### D20. The Notion pilot passed

Decided by the owner on 2026-12-29, by merging the pull request that adds this entry. The ticket is NL-3. Two tickets went from authorized in Notion to a merged pull request with no ticket in Linear: ENG-4, a one-line documentation ticket (#34), and ENG-6, a README change (#39). This is the pass that [D10](#d10-linear-stays-the-tracker-for-this-project-until-the-pilot-passes) and [D13](#d13-this-project-is-dispatched-from-linear-until-the-notion-pilot-passes) wait for: this project's work is authorized and dispatched from Notion from here on, and `/dispatch` may run more than one worker.

What the two runs showed:

- **The gate held.** With `Authorized` ticked, `Runner` Claude and the status Ready for Agent, but `Route` empty, the `Dispatchable` formula read unticked and the queue query returned no row, so no worker was launched. Once the owner set `Route`, both returned the ticket. The two unauthorized seed tickets were never returned.
- **One worker, one branch, one pull request.** The worker claimed the ticket (`Writer`, claim generation 1), set In Progress and `Attempts` 1, pushed `eng-4-list-specs-in-agents`, opened the pull request and released the claim. ENG-6 went the same way on `eng-6-readme-status-table`.
- **Review of ENG-4.** CI passed. The review job reported `needs-owner` with one owner risk, because the change touches `AGENTS.md`. The dispatcher started no fix round and changed nothing.
- **In Review, on ENG-6.** The change touched `README.md` only, which has no owner-only risk class. CI passed and the review job reported `clean`, with no thread. The status line read `merge-ready`, so the dispatcher set the ticket to In Review and marked `Agent status` with the head commit. The ticket went Ready for Agent, In Progress, In Review with no edit by hand.
- **Merge to Done.** The GitHub pull requests property's status auto-update set it. The owner read the ticket's version history in Notion: the GitHub connection changed the status from In Progress to Done at 04:17:45 UTC on 2026-12-29, two seconds after the merge. No person and no agent set it, so the fallback in [D18](#d18-the-dispatcher-may-set-done-only-for-a-merged-pull-request) was not needed. The ticket's last-edited time did not move, so that property does not show the change. ENG-6 read Done on the dispatcher's next read, within half a minute of its merge, again with no agent write.
- **No clutter.** The synced pull request rows are stored inside the Tickets database. By the worker's own record, its Notion calls were reads of the ticket and the project row and writes to its own ticket.

What the runs did not exercise, so the pass is narrower than the acceptance list on NL-3:

- **A blocked ticket, a failed check and a fix round.** The dispatcher has not met an authorized ticket with an open blocker, a failing check or a ticket in Rework. The formula's blocker rows were checked on a throwaway ticket, not through the dispatcher.
- **More than one worker,** and Codex with Symphony (NL-4).

Gaps the runs found, to be ticketed:

- A Done ticket with `Authorized` still ticked reads as `Dispatchable`. The queue query filters on status; a view that filters only on the formula does not.
- A finished ticket that waits for the owner still reads In Progress, with an `Agent status` written before CI reported (NL-47).
- The status line reads `fix` when the review outcome is `needs-owner` and nothing is to be fixed.
- Notion turns a file name ending in `.md` into a web link when it is written outside code formatting. One Workpad edit then failed to match.

Why: [D10](#d10-linear-stays-the-tracker-for-this-project-until-the-pilot-passes) set the condition, a ticket gone end to end in Notion, and ENG-4 met it. ENG-6 added the In Review step, which ENG-4 went past: with a `needs-owner` outcome its status line read `fix`, which moves nothing.

What would change it: a run from Notion that loses work or acts on a ticket the owner did not authorize. Dispatch would go back to one worker until the cause is fixed.

### D21. A session may merge a pull request that the owner names

Decided by the owner by merging the pull request that adds this entry. The ticket is ENG-10. The session the owner is talking to may merge a pull request that the owner names there, if the status line reads `next=merge-ready` with `policy=recommend` and the head has not moved since. The rule is in [workflow.md](workflow.md#merging-for-the-owner). This is the policy decision that [D15](#d15-spec-driven-review-is-the-direction-for-review-at-scale) left open, for this case only.

- **The owner still decides every merge.** There is no standing permission, and workers, the dispatcher, reviewers, CI jobs and scheduled runs still never merge.
- **What stays with the owner:** every `needs-human` or `hold` line, and every pull request that changes `specs/` or this log. The risk rules class this log as ordinary documentation, so the line alone would not stop one.
- **How much it covers:** little, on purpose. Of the 42 pull requests merged by 2026-12-29, before this entry, 5 changed only files that pass both the risk rules and the exclusion above (#10, #14, #19, #29 and #39). Ordinary code has no risk class, so its line reads `hold`.
- **What enforces it:** nothing on GitHub. Agents use the owner's account, so GitHub cannot tell the two apart. In Claude Code, `.claude/settings.json` no longer refuses `gh pr merge`, only its `--admin` and `--auto` flags, and it now refuses `gh api` calls to the pull request merge endpoint and the `mergePullRequest` and `enablePullRequestAutoMerge` mutations. These rules match the text of a command, so they stop only these forms: a GraphQL query read from a file, for example, gets past them. The other conditions are for the agent to follow. The merge commit's body says when an agent merged, by convention only. (Amended by ENG-13: added the `enablePullRequestAutoMerge` rule and what the rules miss.)

Why: the owner asked for sessions to be able to merge. The limits were proposed by the agent that drafted this entry.

What would change it: a merge the owner did not ask for, or of a commit that was not checked, would end it. Risk classes for ordinary code would widen what it covers.

### D22. The Control room page is the one page created without a parent

Decided by the owner on 2026-12-29, on the pull request of ENG-11 ([#40](https://github.com/vnsparacio/notion-linear/pull/40#issuecomment-8175323627)). The deploy step in [control-room/README.md](../control-room/README.md#deploy) creates the Control room page at the top level of the owner's private section, and the page is moved under the Engineering page straight away. It is the one exception to the rule that every page is created with a parent and that nothing is created outside the two databases. It covers no other page, and the procedure is not to be copied for one.

The owner's comment, in full. R2 is the review finding that this step creates a page without a parent:

> R1: approved. R2: approved as an exception for this page. R3: settled by ENG-11. R4: accepted for a spike; I saw the block read the live Tickets database.

Why: the CLI's `ntn workers customblocks make` takes no parent.

What would change it: `customblocks make`, or another way to deploy the block, taking a parent. The page would then be created under the Engineering page and the exception would end. Removing the Control room would end it too.

### D23. Every Linear ticket moves to Notion, closed ones included

Decided by the owner on 2026-12-29, in a session, and recorded in the spec [ENG-57](../specs/ENG-57/spec.md#decisions), which holds the options and what each costs. The rules that follow from it are in the [migration plan](migration-plan.md). Nothing has been moved, as of 2026-12-29 (UTC).

Added 2026-12-30 (UTC): every ticket has since moved, all 459 of them, and the owner accepted the move ([result](migration-plan.md#result-of-the-run)). The one exception made during the run is [D26](#d26-one-exception-to-do-not-widen-the-rule-during-a-run-for-pull-request-110).

This replaces the proposed item "Migration", which said that only open tickets and active projects move and that closed history stays in Linear. That no longer holds.

Two answers in the owner's words:

- **Closed tickets:** "they should come over as done rows... I may pick those projects back up, and it'll be helpful to have the context present as "normal" tickets instead of a separated archive"
- **Formatting:** "it's ok if formatting gets a little mungled"

The other questions. The owner was shown Q1 to Q12 with a recommendation for each and adopted all twelve, then gave a different rule for Q5 the same day, which stands. The owner chose P1 and P2 in a question dialog, and accepted the recommendations for P4 and P5 when each was put as a question.

| Id | Question | Decision |
|---|---|---|
| Q1 | Status of Canceled and Duplicate tickets | Their own: Canceled or Duplicate |
| Q2 | Comments | In the body, word for word with date and author, in a collapsed "Linear history" section above an empty Workpad |
| Q3 | Dates and status history | Two new date properties, `Linear created` and `Linear closed`, and the status changes as lines in Linear history |
| Q4 | Relations to and from closed tickets | All kept: `Blocked by`, `Parent`, a "Related" line and a "Duplicate of" line |
| Q5 | Which Notion project a ticket goes to | Each Linear team maps to one Notion project. The pairs are on the ENG-57 ticket in Notion |
| Q6 | This repository's `NL-n` tickets | All of them move, into this repository's project |
| Q7 | Which differences still stop the run | Lost or changed content. Any other difference is listed, and the run goes on |
| Q8 | Labels with no property | New `Workstream` options only for the lanes open tickets use. Every other label goes in a "Linear labels" line in the body |
| Q9 | Pull request links | `PR` gets the newest and Linear history lists all, if the trial shows that setting `PR` changes nothing else on the row. Otherwise they are only listed |
| Q10 | Files stored in Linear | The link is kept, and the owner gets the list |
| Q11 | How the tickets are written | A script, with a Notion token that the owner creates for the two databases and revokes afterwards |
| Q12 | NL-5 and NL-45 | The spec replaces both, and the owner cancels them in Linear |
| P1 | A ticket's Linear project | A line in the ticket body |
| P2 | Which Linear team the fourth pair means | Confirmed as the planner proposed. It is recorded on the ENG-57 ticket in Notion |
| P3 | Which Notion project rows are used, and what is the repository of each? | One row for each Linear team, as in Q5. This repository's row exists. The other three are new rows. The pairs of team, project and repository are on the ENG-81 and ENG-57 tickets in Notion, not here |
| P4 | What a Linear project itself holds | On the page of its team's Notion project, under a heading for each Linear project. Its updates are dropped |
| P5 | A Linear project's status, priority, lead and target date, and the milestone of closed tickets | As text: under the project's heading, and at the end of the ticket's "Linear project" line |
| P6 | May the migration run create project rows and write on their pages? The rules for agents did not allow it, as the pull request of step 1 reported | Yes, and nothing wider. It may create the project rows that the approved dry-run record names. It may write the one "From Linear" section in the body of those rows and of the existing project row. A new row's values come from the record. The rule texts are in [design.md](../specs/ENG-57/design.md#the-exception-for-project-rows) |

P3 and P6 were answered later, in the dispatching session, on 2026-12-29. The dispatcher had told the owner that two decisions were needed before the real migration: the project and repository for each of the other three Linear teams, and whether the run may create those project rows and write the "From Linear" section. The owner replied: "go for it! do what you think is best and get this over the finish line". The owner gave no reasons.

- **P3:** the choice of rows and repositories was the dispatcher's, on the owner's word in the session ("do what you think is best"), after the owner had given each team's project earlier the same day. The owner confirms it by merging.
- **P6:** decided by the owner, by accepting the dispatcher's recommendation with the words above.

**Still open: P7**, whether the new project rows get the Project template, and **P8**, whether an agent may undo the project part of the run. Neither holds up a ticket: until it is answered, the narrower reading of P6 applies, so the run applies no template and the owner does that part of an undo by hand.

Why: for closed tickets, the owner's reason is in the quote above. The owner gave no reasons for the other answers; the planner's are in the spec. A script is needed because no usable Linear-to-Notion importer was found.

What would change it: the trial on throwaway rows. The dry run waits for it, and it can show that the script does not hold for long bodies, or that `PR` cannot be set (Q9).

### D24. A ticket's status follows its pull request, whoever opened it

Decided by the owner on 2026-12-29, in a session, and recorded in the spec [ENG-65](../specs/ENG-65/spec.md#decisions), which holds the options and what each costs. ENG-71 put it in the rules. The moves are in [tracker.md](playbooks/tracker.md#a-pull-request-opened-outside-the-queue).

| Id | Question | Decision |
|---|---|---|
| D1 | Who makes the moves before the merge | The dispatcher, on its next run |
| D2 | What opening a pull request does | In Progress, draft or not, from Triage, Watch, Backlog and Ready for Agent |
| D3 | Which tickets | Those of this repository that are not authorized, and those with `Runner` Claude |
| D3b | Which tickets that are not authorized, when `Runner` is filled | Only those whose `Runner` is empty or Claude. The owner still moves the tickets of another runner |
| D4 | May a ticket that is not authorized reach In Review | Yes, by the same rule. With no `Spec` it counts as needing none, and the report says "no spec, not authorized" |
| D5 | A pull request closed without a merge | The status stays, and the owner is told |
| D6 | May the dispatcher fill an empty `PR` | Yes, only when it is empty, in the call that makes the opening move |

These ids are the spec's own, not entries of this log. D4 widens [D19](#d19-in-review-means-finished-not-cleared-to-merge) to tickets that are not authorized; In Review still means finished. [D18](#d18-the-dispatcher-may-set-done-only-for-a-merged-pull-request) is unchanged.

Why: the owner gave no reasons. The planner's are in the spec.

What would change it: the owner finding, after about a week, that the board is not current enough when moves wait for a dispatcher run. D1 is then asked again.

### D25. The link that Notion comments on a pull request is accepted

Decided by the owner on 2026-12-30 UTC, in a session, by accepting the dispatcher's recommendation: "Yes, accept and start".

Notion's own GitHub connection posts a comment by itself on each linked pull request, with a link to the ticket. The link holds the ticket's page ID and title; 64 pull requests had one on 2026-12-30. The owner accepts these comments, and a review does not raise them.

The exception is that automatic comment and nothing else. What a person or an agent writes, in a committed file, a commit, or a pull request's title, body or comments, still holds no Notion ID, and that includes quoting or copying the link. [D11](#d11-notion-ids-stay-out-of-this-repository) is otherwise unchanged, and so is the ID search.

Requirement F18 of [ENG-57](../specs/ENG-57/checks.md) allows no Notion ID in a commit or pull request of the migration. It is read as covering what that work writes, so the connection's comment on a migration pull request does not fail it. The spec is not edited.

Why: the owner gave no reasons. The dispatcher's were that the link opens nothing without access to the page, and that the titles are already in the pull request titles.

What would change it: the link opening the page to somebody without access to it, or a ticket title that must not be public.

### D26. One exception to "Do not widen the rule during a run", for pull request 110

Decided by the owner on 2026-12-30 UTC, in a session, and recorded on the ENG-84 ticket in Notion. The [migration plan](migration-plan.md#differences-that-remain) says "Do not widen the rule during a run to make a row pass". Pull request 110 widens the comparison while the run was stopped, and a review raised this.

The dispatcher named that rule and gave two options: accept this one exception and resume at ticket 168, or undo the 167 rows and start again with a new record. It asked "Do you accept this one exception to the plan's rule, so the move can resume once you've merged the fix?" The owner answered: "Accept the exception".

The limit: it covers that pull request only. Another difference stops the run as before, and is again the owner's to decide. The rule itself is unchanged.

Why: the owner gave no reasons.

What would change it: nothing. It was for one stop of one run, and that run is over.

### D27. Linear stays as a read-only archive, and the migration run's exceptions end

Decided by the owner on 2026-12-30 UTC, in a session. The dispatcher asked: "Should I record that Linear stays as a read-only archive for now, and file the ticket to remove those special permissions?" The owner answered: "Yes, do both".

- **Linear stays as a read-only archive for now.** No agent writes to it. The owner set no date.
- **The special permissions of the migration run are removed** from the rules: creating a Tickets row with the status that its record gives it, Done, Canceled and Duplicate included, and creating project rows and writing their "From Linear" section. The run is over: the ENG-84 ticket is Done and the token is revoked ([result](migration-plan.md#result-of-the-run)). Moving another ticket with the script in this workspace would need the owner to put an exception back.

The dispatcher's suggestion, made with the question, was to decide about closing Linear once Symphony has run against Notion. It is a suggestion and not part of the owner's decision.

This ends the exceptions that [D23](#d23-every-linear-ticket-moves-to-notion-closed-ones-included) records under P6, and the one for the status of a new row. The dispatcher's exceptions, the one for merging and the one for the Control room page ([D22](#d22-the-control-room-page-is-the-one-page-created-without-a-parent)) are unchanged.

Why: the owner gave no reasons.

What would change it: the owner deciding to close Linear, or to move more tickets.

## Proposed, not yet confirmed

- **GitHub sync:** use Notion's GitHub pull requests property with status auto-update. Notion's help pages disagree on whether a merged PR marks the task done. Confirmed for a merge ([D20](#d20-the-notion-pilot-passed)): the property set the ticket to Done two seconds after its pull request was merged. Opening a pull request linked it to the ticket and left the status as it was. Not yet confirmed: what the property does when a pull request is closed without a merge. The dispatcher still sets Done for a merged PR that is not Done ([D18](#d18-the-dispatcher-may-set-done-only-for-a-merged-pull-request)), as the fallback.
- **Cycles:** dropped; they were never used in Linear.
- **Triage:** kept, as the Triage and Watch statuses plus `Source`, because agents file findings into it.

## Open

- Whether the Notion REST API returns formula values in the shape the adapter needs.
- Whether `Workstream` should stay one shared select or become per-project.
- Whether to record cost or tokens per ticket, and from what source.
