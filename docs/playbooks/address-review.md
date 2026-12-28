# Address review `<ENG-n or PR#>`

One round of owner feedback, then hand back. Notion operations are in `tracker.md`.

1. Find the feedback: PR comments and inline threads (`gh pr view <n> --comments`, `gh api repos/{owner}/{repo}/pulls/<n>/comments`), and comments on the ticket page in Notion. A thread is open when its latest comment is not the agent's.
2. Check the cap. `Attempts` counts dispatches and fix rounds. After the first build and two fix rounds, do not fix: reply to each open thread, mark the ticket blocked with the remaining decisions, and stop.
3. Check out the PR branch (`git switch <branch> && git pull`). If the PR is already merged, do not push to it: the change needs a new ticket.
4. Claim the ticket (Status In Progress, `Attempts` plus 1) and untick `Agent blocked` if it is set.
5. For each item: fix it if it is in scope and clear. A bigger direction change becomes a follow-up ticket, mentioned in your reply. If it is ambiguous in a way that changes the outcome, ask one question in a reply instead of guessing.
6. Re-run the ticket's validation. Record each item and what was done on the Workpad's Review line, so it is not processed twice.
7. Push, reply on each thread, and hand off for review again.

End with 2 lines at most: the PR link plus a status.
