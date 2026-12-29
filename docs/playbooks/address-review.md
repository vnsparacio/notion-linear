# Address review `<ENG-n or PR#>`

One round of owner feedback, then hand back. Notion operations are in `tracker.md`.

1. Find the feedback: PR comments and inline threads (`gh pr view <n> --comments`, `gh api repos/{owner}/{repo}/pulls/<n>/comments`), and comments on the ticket page in Notion. A thread is open when its latest comment is not the agent's.
2. Check the claim and the cap.
   - If `Writer` names another run, stop and report (Claim in `tracker.md`).
   - If `Runner` and `Route` are not an [allowed pair](../schema.md#dispatch-gate), or either is empty, stop and report both values. If `Runner` is not your own app, stop and report it too. Only the owner changes them.
   - `Attempts` counts the first build and each fix round, whichever app ran it. There are two fix rounds per ticket, shared by Claude and Codex: a change of app, session or writer never adds one. If the Workpad's repair count and `Attempts` minus 1 disagree, pause and report.
   - If an earlier run was interrupted in the middle of a fix round, follow "Picking up an In Progress ticket" in `handoff.md`. It is the same round, so `Attempts` does not change and the next line does not apply.
   - When a new round would start and `Attempts` is already 3 or more, do not fix. Claim the ticket without changing `Status` or `Attempts`, reply to each open thread, then mark the ticket blocked with the remaining decisions, which releases the claim, and stop.
3. Check out the PR branch (`git switch <branch> && git pull`). If the PR is already merged, do not push to it: the change needs a new ticket.
4. If the ticket has a `Spec` or `Spec revision`, run the [pin check](work-ticket.md#pin-check). If it stops you, report and write nothing. Then claim the ticket (`Writer`, `Claim generation`, Status In Progress, `Attempts` plus 1) and untick `Agent blocked` if it is set. On the Workpad's feedback line, record the id of every item in this round and the repairs used and remaining, before you fix anything. From here on, re-read the claim before every ticket write and every push.
5. For each item: fix it if it is in scope and clear. A bigger direction change becomes a follow-up ticket, mentioned in your reply. If it is ambiguous in a way that changes the outcome, ask one question in a reply instead of guessing.
6. Re-run the ticket's validation. On the feedback line, give each id its disposition (fixed in which commit, follow-up, question asked, or declined and why), so that neither app processes it twice.
7. Push, reply on each thread, and hand off for review again, which releases the claim.

End with 2 lines at most: the PR link plus a status.
