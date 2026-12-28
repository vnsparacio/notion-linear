# Prior art

Researched 2026-12-28 from READMEs, plus the command files of the official plugin. Nothing was installed or run.

No public project was found that fully replaces Linear with Notion (issues, projects, triage, GitHub sync). Several use Notion as the control plane for coding agents. None is adopted wholesale; the existing commands are kept and pointed at Notion.

| Project | What it is | Borrowed | Not borrowed |
|---|---|---|---|
| [makenotion/claude-code-notion-plugin](https://github.com/makenotion/claude-code-notion-plugin) | Official plugin: set up a board, plan, build | `Agent status` (text) and `Agent blocked` (checkbox) | Polling every 10 seconds for a reply; a page per code change; going straight to Done with no PR; one ticket at a time |
| [BCPTe/autodev](https://github.com/BCPTe/autodev) | Notion tickets to verified PRs in isolated worktrees | `Authorized` gate, `Attempts`, `Risk`, `Branch`, `PR` | `Cost` (deferred); `Verification result` and `Agent notes` as properties (they go in the Workpad). License is unclear, so ideas only, no code |
| [wankdanker/agent-flywheel](https://github.com/wankdanker/agent-flywheel) | Scheduled poll that picks up tickets | A `Repo` value that routes work | Dispatch by "assigned to the agent user"; assignee stays human-only here |
| [JohnRiceML/ticket-to-pr](https://github.com/JohnRiceML/ticket-to-pr) | Column-driven flow | Nothing new: the lifecycle already has a review status before Done | A `Failed` status; a failed run is `Agent blocked` plus a reason |
| [makenotion/notion-cookbook, notion-task-github-pr-sync](https://github.com/makenotion/notion-cookbook/tree/main/examples/notion-task-github-pr-sync) | Script that comments on a task when its PR closes | Kept as a reference for the merge-to-Done fallback | Running it by hand |
| [zack-nova/symphony](https://github.com/zack-nova/symphony) | Symphony fork that separates the orchestrator from Linear | Nothing | Upstream Symphony 0.0.3 already has a pluggable tracker with five adapters, which is a better base |

## What the research changed

- Added `Agent status`, `Agent blocked`, `Attempts`, `Risk`, `Branch`, `PR` and a `Repo` routing value to the schema.
- Confirmed the two-database layout and the review status before Done, both already planned.
- Settled the open questions it raised; see [decisions](decisions.md).
