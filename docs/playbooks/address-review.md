# Address review `<ENG-n or PR#>`

One round of owner feedback or failing checks, then hand back. Notion operations are in `tracker.md`.

1. Find the feedback: the latest review report, PR comments and inline threads (`gh pr view <n> --comments`, `gh api repos/{owner}/{repo}/pulls/<n>/comments`), and comments on the ticket page in Notion. A thread needs an answer in this round when its latest comment is not the agent's, or when the latest report says its finding is not fixed. A thread you answered before stays open on GitHub until a reviewer or the owner resolves it; that alone is not new feedback.
   - **A `reason` in your prompt** is what the dispatcher saw on the pull request. Start there, but still look for the rest.
   - **Failing checks** (`reason=ci-failed`): run `gh pr checks <n>`. Each check that fails on the head commit is an item in this round, even with no review comment. Its id is the check's name and that commit. Find the cause in its log (`gh run view <run id> --log-failed`; the run id is in the check's link). If you cannot read the log, run the check's command from its workflow file yourself. Fix the cause, and never weaken the check.
2. Check the claim and the cap.
   - If `Writer` names another run, stop and report (Claim in `tracker.md`).
   - If `Runner` and `Route` are not an [allowed pair](../schema.md#dispatch-gate), or either is empty, stop and report both values. If `Runner` is not your own app, stop and report it too. Only the owner changes them.
   - An owner risk (`R1` in a review report) is the owner's to settle, and so is what an `incomplete` review is missing. Change nothing for one unless the owner has said what to do. If nothing else needs an answer, stop here and report which decisions are open: you have claimed nothing, so no fix round is spent.
   - `Attempts` counts the first build and each fix round, whichever app ran it. There are two fix rounds per ticket, shared by Claude and Codex: a change of app, session or writer never adds one. If the Workpad's repair count and `Attempts` minus 1 disagree, pause and report.
   - If an earlier run was interrupted in the middle of a fix round, follow "Picking up an In Progress ticket" in `handoff.md`. It is the same round, so `Attempts` does not change and the next line does not apply.
   - When a new round would start and `Attempts` is already 3 or more, do not fix. Claim the ticket without changing `Status` or `Attempts`, reply to each open thread, then mark the ticket blocked with the remaining decisions, which releases the claim, and stop.
3. Check out the PR branch (`git switch <branch> && git pull`). If the PR is already merged, do not push to it: the change needs a new ticket.
4. If the ticket has a `Spec` or `Spec revision`, run the [pin check](work-ticket.md#pin-check). If it stops you, report and write nothing. Then claim the ticket (`Writer`, `Claim generation`, Status In Progress, `Attempts` plus 1) and untick `Agent blocked` if it is set. On the Workpad's feedback line, record the id of every item in this round and the repairs used and remaining, before you fix anything. From here on, re-read the claim before every ticket write and every push.
5. For each item: fix it if it is in scope and clear. A bigger direction change becomes a follow-up ticket, mentioned in your reply. If it is ambiguous in a way that changes the outcome, ask one question in a reply instead of guessing.
6. Re-run the ticket's validation. On the feedback line, give each id its disposition (fixed in which commit, follow-up, question asked, or declined and why), so that neither app processes it twice.
7. Push, and reply on each thread with its disposition and the full commit id. A failing check has no thread, so its disposition is only in the Workpad. **Your reply does not close a finding.** Never resolve a thread, not even one you are sure is fixed: the next review does that after re-running the reproduction on the new commit, or the owner does.
8. Hand off for review again, which releases the claim. Say in the Workpad and in your last lines that `<full commit id>` needs a new review. The review of the earlier commit does not count for it. You do not request the review yourself:
   - **With `/dispatch`:** the dispatcher requests it on its next run, once CI has finished on the new commit. The old threads and a used-up fix cap do not prevent it.
   - **Without it:** the owner does, with `gh pr ready <n> --undo && gh pr ready <n>` where a CI review job runs, or by starting a fresh session with `review ticket`.
   - **If you pushed nothing** in this round, there is no new commit to review. Say so: the owner decides on the open threads.

End with 2 lines at most: the PR link plus a status.
