# ENG-17: checks and PR status on the ticket row, and the ticket header

> Owner's test: could two reasonable engineers read this and build different things? Decide the disputed case now, under Decisions.

## Amendment: the header after its trial (ENG-54)

The header was built as a trial and failed F12: Notion asked for access on every ticket. This amendment says what can become of it. `Checks` and `PR status` are built, and nothing about them changes.

**The owner has answered none of D7 to D9.** Until then no ticket for the header may be created or started. The sections below describe the header as recommended: still a layout module, but it no longer asks for access to the page it is on (D7 (a)), and it has no buttons (D9 (a)). [What each answer means](#what-each-answer-means) says what changes otherwise.

- **Changed ids:** F12 and F23. **New:** F25, F26. **Waiting for D9:** F10, F11, F21, F26.
- **Open tickets that cite the old text:** ENG-45 and ENG-46. Neither may start on it.

### What is known about the prompt

The trial is reported, not reproduced: an agent cannot see the block in Notion. The documentation was read on 2026-12-29.

| Statement | Source |
| --- | --- |
| The module appeared at the top of every ticket. It showed "Review access", and after approval the strip worked on that ticket | The owner's trial, 2026-12-29, as recorded on ENG-37 and ENG-54 |
| Every other ticket showed "Review access" again. "it worked but i have to do it on every single ticket now" | The same trial; the quote is the owner's |
| The trial block declares read and update on `containing_page`, read on the Tickets data source, and `github.com` | `control-room/src/index.ts` at `061a44e` |
| Notion can ask again when a deployment adds grants, when a block requests access to a different containing page, or when a binding changes | [Notion, Viewer approval](https://developers.notion.com/custom-blocks/guides/security.md#viewer-approval) |
| A grant can name the containing page, a bound data source or the whole workspace. A bound data source covers its rows, for reads by ID | [Notion, Page grant resources](https://developers.notion.com/custom-blocks/reference/context.md#page-grant-resources) and [Page targets](https://developers.notion.com/custom-blocks/reference/pages.md#page-targets) |
| The prompt repeats because each ticket is a different containing page | **Inference.** It fits the rows above. Nobody has confirmed it |
| Without the `containing_page` grants, the approval for Tickets is enough on every ticket | **Inference.** No page read says how often a layout module asks |
| The Tickets grant also lets the block read the page it is on, because that page is a row of Tickets | **Inference.** The documentation says that a grant must cover the target page. It does not say whether a row counts when it is addressed as the containing page |

Notion's pages are not fully consistent: the [Workers guide](https://developers.notion.com/workers/guides/custom-blocks.md#grants) says that page calls run with the viewer's own access, and the pages reference says that they need an approved grant. So only another trial can settle the last three rows.

## User

The owner, on a ticket's page in Notion, deciding whether to merge, answer, authorize or wait.

## Problem

The case for merging is not on the ticket. The owner collects it from the Workpad, the pull request, its checks and its review report.

## Current behavior

Checked on 2026-12-29, on `main` at `e88c633`, in the live Tickets database and in `@notionhq/custom-blocks` 0.10.3.

- The row holds `PR`, `Agent status` and `Status`. No property holds the result of the acceptance checks, CI or the review.
- `scripts/pr-status.mjs` prints one line per pull request with CI, fix rounds, risk, policy, next step and reason. The dispatcher acts on it, and the line is then gone. It has no field for the review or the open threads; only `--json` does.
- A custom block can read properties, not page bodies or comments. The SDK returns only stored text for a formula and does not evaluate it.
- The connector reads a text property as Markdown. A test write of `specs/_template/_x_.md` came back as `specs/_template/x.md`. The same text inside backticks came back unchanged.
- Any property write moves the ticket's last-edited time, which orders the control room's Merge list.
- The SDK lists a layout module as one of the places a block can go. Its command line places only inline blocks and custom pages.

Since then, on `main` at `061a44e`: steps 1 to 3 of the plan are merged, so `Checks` and `PR status` exist and are written. The trial header, which shows only the lifecycle strip, is deployed and is in the layout of the Tickets pages.

## Desired outcome

Two new text properties on Tickets, and a header on every ticket page that shows them.

| Property | Writer | When |
| --- | --- | --- |
| `Checks` | The worker that holds the claim, if it writes through the Notion connector | At hand-off for review, in the call that releases the claim |
| `PR status` | The dispatcher, for every authorized ticket with a pull request, whichever its `Runner` (D4) | On a run where something other than `checked` changed (D2), if `Writer` is empty |

The first version covers workers that write through the connector, in Claude Code or Codex. A worker that Symphony starts writes through the adapter's `notion_api` tool, which cannot claim or release a ticket today. How it will is NL-49, an open ticket in Linear, and this spec does not decide it. Until then its tickets have no `Checks`, and the header says "None yet". They still get a `PR status`, because the dispatcher writes that.

### `Checks`

`<passed>/<total> at <commit>`, then the ids that did not pass, by reason:

`4/6 at 1a2b3c4; failed: F2; owner: F6`

- **Total**: the ticket's requirement ids from `Spec revision`. With no pinned spec, its acceptance checks, numbered `A1`, `A2` and so on in the order of the ticket body.
- **Commit**: the first 7 characters of the pull request's head at hand-off.
- **Passed**: the check ran on that commit and passed. One that ran only on an earlier commit is `not run`.
- **Groups**, in this order, each left out when empty: `failed`, `not run`, `owner`. `owner` is a check that only the owner can judge. It is in the total and never counts as passed (D3).
- CI is not counted. It is in `PR status`.

### `PR status`

`PR #<n> head=<commit> checked=<UTC time> ci=<state> review=<state> threads=<open> fixes=<used>/<cap> risk=<class> policy=<verdict> next=<step> reason=<reasons>`

- The fields mean what they mean in the script's line and `--json` output. `checked` is when the script read GitHub, to the minute. `reason` is last, because it can hold spaces.
- The script prints the whole value. The dispatcher copies it and composes nothing.
- A run that finds only a newer `checked` writes nothing. So the age in the header means that nothing changed since, or that no dispatcher has run (D2).
- On a ticket whose `Runner` is not Claude, the dispatcher writes `PR status` and nothing else (D4).

### The ticket header

A layout module, so it is on every ticket page without being added to each one. The owner places it once, in the layout editor (D6). It asks for access to the Tickets database and to `github.com`, and not to the page it is on (F25). The owner approves that once, not on each ticket (F12). From top to bottom:

| Part | Shows | Reads |
| --- | --- | --- |
| Lifecycle strip | Five steps, with one highlighted | `Status` |
| Verdict | One sentence, from the table below | `PR`, `PR status`, `Status`, `Agent status`, `Writer`, `Runner` |
| Evidence: Pull request | Number as a link, head commit, "read 3h ago" | `PR`, `PR status` (`PR #`, `head`, `checked`) |
| Evidence: Spec | Requirement ids and commit, as a link; else "No spec pinned" | `Spec`, `Spec revision` |
| Evidence: Checks | The tally and the ids that did not pass | `Checks`, `PR status` (`head`) |
| Evidence: CI | Passed, failed, pending, missing or unknown | `PR status` (`ci`) |
| Evidence: Review | Its state and the number of open threads | `PR status` (`review`, `threads`) |
| Evidence: Risk | The ticket's estimate beside the class of the changed files | `Risk`, `PR status` (`risk`) |
| Run panel | Runner and route, who holds the ticket, the agent's line, fix rounds used of 2, branch, last edit | `Runner`, `Route`, `Writer`, `Agent status`, `Attempts`, `Branch`, `Updated` |
| Owner's actions, only with D9 (b) | The buttons for this status | `Status`, `Agent blocked`, `Authorized`, `Runner`, `Route`, `Blocked by`, `PR`, `Writer` |

**Lifecycle strip.** Backlog, Ready for Agent, In Progress, In Review, Done. A status outside the five takes the place of one, under its own name: Triage and Watch replace Backlog, Rework replaces In Progress, Merging replaces In Review, Canceled and Duplicate replace Done.

**Verdict.** The first row that matches:

| Facts | Sentence |
| --- | --- |
| Status is Done, Canceled or Duplicate | "Closed. The facts below are the last ones read before that." |
| No `PR` | "No pull request yet." |
| `PR` set, no `PR status` | "Not read yet. The dispatcher fills this in on its next run." |
| `Writer` is filled | "An agent is working on this. The facts below are from before its run." |
| `Writer` is empty, `Runner` is not Claude, and Status is Rework or In Progress | "An agent may be working on this. The facts below may be from before its run." |
| `next=closed` | "Merged." or "Closed without a merge.", from `reason` |
| `next=merge-ready` | "CI and the review passed. Ready for your merge decision." |
| `next=hold` or `needs-human`, Status is In Review, and `Agent status` says `In Review at` this head | "Finished. Before merging, inspect or decide:" and the reasons |
| `next=needs-human` | "Stuck. It needs you:" and the reasons |
| `next=hold` | "On hold:" and the reasons |
| `next=fix` | "Needs a fix:" and the reasons |
| `next=wait` | "Waiting:" and the reasons |
| `next=verify` | "Needs another check:" and the reasons |

**During a run.** On either "An agent" row, the evidence is dimmed and nothing in it is styled as passed. The second of those rows is there because `Writer` does not show every run: a worker that Symphony starts cannot set it (NL-49), and the ticket does not say how its worker was started. Only a Claude ticket is sure to have a `Writer` during a run. So on any other ticket, an empty `Runner` included, the status decides. The cost is that a finished Codex or Local ticket shows this sentence until the owner moves it to In Review.

**Owner's actions.** Only if D9 is (b). With D9 (a) the header has no buttons: the pull request number is a link, and the owner acts in the control room or on the ticket's own properties. An unanswered `Agent blocked` comes first, in any open status but Rework.

| Status | Actions |
| --- | --- |
| Agent blocked | Answer; Open PR if there is one |
| Triage, Watch | Backlog, Duplicate, Cancel; from Triage also Watch |
| Backlog | Authorize, with the control room's gate |
| Ready for Agent | Authorize if it is not authorized; else none, and the reason it waits |
| In Progress | Open PR if there is one; Send to rework when `next=fix` and `Writer` is empty |
| Rework | None: "Fix round, waiting for a worker" |
| In Review | Open PR to merge; Send to rework |
| Merging | Open PR |
| Done, Canceled, Duplicate | None |

Authorize and the triage moves are the control room's own writes. Answer and Send to rework are what ENG-16 specifies, and wait for it. The header never merges.

## Non-goals

- Building any of it here, and the project header.
- The Symphony adapter: what its `notion_api` tool may write, and how a worker that uses it claims and releases (NL-49).
- A history of tallies or status lines. Each property holds the latest value.
- Reading GitHub from the block.
- Letting the header or `PR status` clear a merge. The owner still decides, and a session that merges for the owner still runs the script again.

## Examples

- **Ready to merge.** `Checks` is `6/6 at 1a2b3c4` and `PR status` has `head=1a2b3c4 ... next=merge-ready`. The strip is on In Review, the verdict is "CI and the review passed. Ready for your merge decision." and the pull request number links to it. With D9 (b) there is also a button, "Open PR to merge".
- **Finished, with something to inspect.** `next=needs-human reason=workflow: docs/playbooks/tracker.md`, In Review. The verdict is "Finished. Before merging, inspect or decide: workflow: docs/playbooks/tracker.md".
- **A Codex ticket sent back to Rework.** `Writer` is empty and `PR status` still has `next=merge-ready`. The verdict is "An agent may be working on this. The facts below may be from before its run."
- **Rework.** The strip reads Backlog, Ready for Agent, **Rework**, In Review, Done.
- **No pinned spec, five acceptance checks, the last for the owner.** `Checks` is `4/5 at 1a2b3c4; owner: A5`.

## Failure states

- **The tally is for an older commit** than `PR status`. The tally stays, marked "for an older commit, 1a2b3c4", and never looks passed (D1).
- **An agent holds the ticket.** The verdict says so, and the evidence is dimmed (D1).
- **An agent may be at work, and `Writer` cannot show it.** On a ticket whose `Runner` is not Claude, in Rework or In Progress, the verdict says so and the evidence is dimmed, even at `next=merge-ready` (F24).
- **A property is empty.** Its row says "None yet". With no pull request, the evidence table is only the Spec row.
- **`PR status` cannot be read**, or names another pull request than `PR`. "The PR status could not be read." with the raw text below. No verdict, and CI and Review say "Unknown".
- **The script fails.** The dispatcher writes no `PR status`. The old value stays, with its age.
- **The value is too long.** Whole reasons are dropped from the end, and it ends `; +3 more`.
- **Notion asks for access on every ticket, or the header cannot read its ticket without the `containing_page` grant.** The second trial fails, and D8 says what happens. The header is not built further.
- **A write from the header fails** (only with D9 (b)). The message is shown, and the ticket and the button stay as they were.
- **A column is not connected, or the viewer cannot read the page.** The header names the columns, or says that the ticket cannot be read. It shows no verdict and no buttons.

## Decisions

The owner answered D1 to D6 in the session on 2026-12-29. D7 to D9, from ENG-54, are **open**. "Recommended" marks what the planner advised.

| Disputed case | Options | Answer | Answered by |
| --- | --- | --- | --- |
| **D1.** A fact is stale: the tally is for an older commit, or an agent has taken the ticket again | (a) Show it, marked, with its age. Costs a second look to see that it is old. (b) Hide it until it is written again. Never misleads, but the header is empty during every fix round. Recommended: (a) | **(a).** A stale fact is shown, marked, with its age | The owner, in the session, 2026-12-29 |
| **D2.** When `PR status` is written | (a) Every run. `checked` is the true age, but every ticket's last-edited time moves each run, which scrambles the control room's Merge order. (b) Only when something other than `checked` changed. Quiet, but "read 3h ago" can mean unchanged for 3h, or that no dispatcher ran. (c) On a change, or after an hour. In between on both. Recommended: (b) | **(b).** Written only when something other than `checked` changed | The owner, in the session, 2026-12-29 |
| **D3.** A check that only the owner can judge | (a) In the total, listed under `owner`, never passed. A finished ticket can read 5/6. (b) Left out of the total. It reads 5/5, and nothing says that a check is left. Recommended: (a) | **(a).** In the total, listed under `owner`, never passed | The owner, in the session, 2026-12-29 |
| **D4.** Tickets of the other runners. The dispatcher reads only Claude's today | (a) Claude tickets only. A Codex ticket's header says "Not read yet". (b) Every authorized ticket with a pull request, writing only `PR status` on the others. One more query each run. Recommended: (b) | **(b).** Every authorized ticket with a pull request is read. On the other runners' tickets only `PR status` is written | The owner, in the session, 2026-12-29 |
| **D5.** Who adds the two properties to the live database | (a) The owner, in Notion: two text properties, exact names. (b) An agent through the connector, once the owner says so in a session. Recommended: (a), together with the property from ENG-16 | **(b).** An agent adds both through the connector, once the owner says so in a session. The planner recommended (a); the owner chose (b) | The owner, in the session, 2026-12-29 |
| **D6.** Who places the header | (a) The owner, in the layout editor: once, for every ticket. The command line and the connector offer no way to do it. (b) No layout module: an inline block in the Ticket template. An agent could place it, but existing tickets would not get it. Recommended: (a) | **(a).** The owner places it in the layout editor, once, because neither the command line nor the connector can | The owner, in the session, 2026-12-29 |
| **D7.** What becomes of the header, now that Notion asks on every ticket | (a) One more trial: the same strip, without the `containing_page` grants. Costs one small ticket, one deploy and one look by the owner, and it may fail. (b) The same content in the control room block, and no header. That block stays on one page, so its page does not change under it. Costs a new spec, and the case for merging is then not on the ticket. (c) Drop steps 4 and 5. No more work. The owner reads `Checks` and `PR status` as raw text, with no sentence, and nothing marks a tally for an older commit. The layout can [pin properties](https://www.notion.com/help/layouts) under the title. (d) Keep the header and accept the prompt: at least one approval on each ticket, new ones included. Whether it is asked again later on the same ticket is not known. (e) Ask for read access to the whole workspace instead. The block could then read every page the owner can, private ones included, and it may still ask on every ticket. Recommended: (a), the cheapest way to learn whether the header can work | **open** | |
| **D8.** If the second trial also fails | (a) Move the content to the control room, as D7 (b), through a new spec. (b) Drop it, as D7 (c). (c) Accept the prompt, as D7 (d). (d) Try workspace access, as D7 (e). Costs as in D7. Recommended: (a). The rules for the sentence and the evidence do not depend on where they are shown. Asked now, so that a failed trial does not wait for another decision | **open**; needed only with D7 (a) | |
| **D9.** Does the header have buttons? To change its ticket without the `containing_page` grant, it must ask for update access to all of Tickets, which this spec forbids today | (a) No buttons, read access only. The rule stays. Costs a trip to the control room to authorize, triage, answer or send back; step 5 is dropped. (b) Buttons, with update access to all of Tickets, as the control room has already. The rule is replaced by F26: the code writes only to the ticket it is on. Costs a second block that Notion allows to change any ticket. Recommended: (a) | **open**; needed with D7 (a). With D7 (d) the buttons can keep the access they have today | |

### What each answer means

| Answer | The header | F12 | Other ids | ENG-45 | ENG-46 | The trial block and module |
| --- | --- | --- | --- | --- | --- | --- |
| **D7 (a), D9 (a)** | As described here, if the second trial passes | Tried again, without `containing_page` | F10, F11, F21 and F26 withdrawn | Rewritten without the actions, re-pinned, and blocked by the second trial | Canceled | Stay. The trial's deploy replaces the block, and the module is used again |
| **D7 (a), D9 (b)** | The same, with buttons | The same | F10, F11, F21 and F26 apply | Re-pinned with F25 and F26 added, and blocked by the second trial | Re-pinned | The same |
| **D7 (b)** | Dropped | Withdrawn, failed | F6 to F11, F15 to F18 and F21 to F26 withdrawn. The new spec takes over the rules it keeps under its own ids | Canceled | Canceled | Removed |
| **D7 (c)** | Dropped | Withdrawn, failed | As D7 (b), with no new spec | Canceled | Canceled | Removed |
| **D7 (d)** | As approved before ENG-54 | Withdrawn: the owner accepts the prompt | F25 and F26 withdrawn; F23 as before | Re-pinned | Re-pinned | Stay |
| **D7 (e)** | As described here, reading through workspace access | Tried again, with that access | F25 names `workspace` instead; D9 is needed here too | As D7 (a) | As D7 (a) | As D7 (a) |

If the second trial fails, D8 (a) reads as D7 (b), D8 (b) as D7 (c), D8 (c) as D7 (d) and D8 (d) as D7 (e).

"Removed" is in [plan.md](plan.md#if-the-header-is-dropped). Re-pinning and canceling wait until this amendment is merged with the answers in it, and only the owner cancels a ticket.
