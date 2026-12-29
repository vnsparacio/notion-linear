# ENG-8: keep file names intact in Notion titles and Workpads

## Spec

> Owner's test: could two reasonable engineers build different things?

- **User**: the owner, who reads tickets, and the agents that edit them later.
- **Problem**: Notion rewrites some file names written as plain text. The stored text then differs from what the agent wrote, and a later edit that quotes the written text does not match.
- **Current behavior**: observed on 2026-12-29; see [Observed](#observed).
- **Desired outcome**: every file name an agent writes is stored as written, and an edit that does not match is noticed and never silently dropped.
- **Non-goals**: changing the playbooks (the implementation ticket does that); repairing text already stored; the body damage that the migration plan tracks; text a person types; Notion comments and GitHub text.
- **Examples**:
  - Title: ``Fix a broken link in `README.md` ``
  - `Agent status`: ``claude: editing `docs/playbooks/tracker.md` ``
  - Body or Workpad: ``Changed paths: `src/__init__.py`, `run.sh` ``
- **Failure states**: a name is written bare, so Notion links or restyles it; an edit's old text does not match; a call with several replacements applies some and only warns about the others.
- **Decisions**:
  - **Q1, names in ticket titles: (a), code formatting, as everywhere else** (the owner, in the session, 2026-12-29). The name is kept, and it shows as code wherever Notion renders the title's formatting. Not chosen: (b) titles never name a file ("the README" instead).
  - **Q2, a Workpad edit does not match: (a), fetch the page, rebuild the old text from what is stored, retry once, then stop and report** (the owner, in the session, 2026-12-29). One extra read and write. Not chosen: (b) stop and report at once.
  - Decided in this spec: the rule covers every file name and path, not only the endings seen to be rewritten, because Notion's list is not ours and can change (planner).
  - Decided in this spec: code formatting is for Notion only and does not travel into the branch name or pull request title (planner).

## Observed

Both rows come from one create call on a throwaway ticket in the Tickets database, followed by one fetch. The ticket was never authorized and was moved to the trash afterwards.

| Place | Written | Stored, as fetched |
| --- | --- | --- |
| Title, bare | `bare README.md` | `bare [README.md](http://README.md)` (link added) |
| Title, coded | ``coded `AGENTS.md` `` | `coded <code>AGENTS.md</code>` (unchanged, shown as code) |
| `Agent status`, bare and coded | ``bare tracker.md and coded `handoff.md` `` | `bare [tracker.md](http://tracker.md) and coded <code>handoff.md</code>` |
| Body, bare path | `docs/playbooks/tracker.md` | `docs/playbooks/[tracker.md](http://tracker.md)` |
| Body, coded path | `` `docs/playbooks/tracker.md` `` | `<code>docs/playbooks/tracker.md</code>` |
| Workpad, bare and coded | `handoff.md`, `` `handoff.md` `` | `[handoff.md](http://handoff.md)`, `<code>handoff.md</code>` |

Also observed in the same session:

- Linked when bare: names ending `.md`, `.sh`, `.py`, `.rs`, `.so`, `.pl`, `.zip`. Not linked: `.ts`, `.js`, `.json`, `.mjs`, `.yml`, `.txt`.
- A bare `__init__.py` was stored as a bold `init` followed by `.py`. Coded, it was unchanged.
- A fenced code block kept every name unchanged.
- An update to the title, `Agent status` and Workpad with coded names stored them unchanged.
- An edit whose old text was the bare `W1 bare: handoff.md` failed with "No matches found". The same edit quoting the stored link form matched.
- An edit whose old text used backticks matched the stored `<code>` form, with a `fuzzy_match` warning.
- In a call with three replacements, one of which matched nothing, the other two were applied. The response was a success with a `no_match` warning.
- A SQL-mode query returned `Title` and `Agent status` with no formatting at all, so it cannot tell a coded name from a linked one. A fetch and a rows-mode query can.

## Design

> Owner's test: which component owns this? What breaks for old clients? What new dependency is accepted?

- **State owner**: `docs/playbooks/tracker.md` states the rule once. `docs/playbooks/decompose.md` (new tickets and follow-ups) and `docs/playbooks/work-ticket.md` (Workpad, pull request title) point to it.
- **Interfaces**: Notion page content and properties, written through the connector. No schema change.
- **Data flow**: the agent writes Markdown with backticks; Notion stores code formatting; a fetch returns it as `<code>` tags.
- **Constraints**:
  - The rule lives in `docs/playbooks/tracker.md`, and other playbooks link to it instead of restating it (binding).
  - No script, hook or escaping function is added (binding).
  - A short "File names" section before the Workpad section (preference).
- **Alternatives**: escaping the dot or inserting an invisible character would change the stored text, so names could no longer be searched or copied; neither was tried. Removing links after writing needs a second write and does not restore a name already restyled.
- **Trade-offs**: names show as code, and an agent has to remember the backticks. Nothing enforces the rule.
- **Rollback**: revert the playbook change. Stored text stays readable either way.

## Checks

> Owner's test: would each check fail on a plausible wrong implementation? What still needs judgment?

Ids are permanent. Never renumber or reuse one. "Fetch" means a page fetch or a rows-mode query, never SQL mode. Live checks use a throwaway ticket that is never authorized and is trashed afterwards.

| Id | Input | Expected output | Wrong version it catches | Evidence type | Owner |
| --- | --- | --- | --- | --- | --- |
| F1 | Following the playbooks, create a ticket whose title names `README.md`, then fetch it | The name is inside code formatting, with no `http://` link | The rule covers Workpads only, so titles stay bare | Live create and fetch | worker |
| F2 | Set `Agent status` to a line naming `docs/workflow.md`, then fetch | The whole path is in one code span, with no link | Only the file name is coded, or the property is left out of the rule | Live update and fetch | worker |
| F3 | Create a follow-up ticket body naming `run.sh` and `__init__.py`, then fetch | Both are coded and unchanged, with no link and no bold | The rule says "`.md` files" only | Live create and fetch | worker |
| F4 | Write a Workpad line naming `handoff.md`, then edit that line quoting the text as written | The line is stored coded and the edit applies | Names are coded on create but not on later Workpad edits | Live edit and fetch | worker |
| F5 | With a ticket title that holds a coded name, derive the pull request title as the playbook says | The pull request title has the name with no `<code>` tag and no link markup | The stored property value is pasted into the title | Live fetch and the derived title | worker |
| F8 | The implementation pull request's diff | The rule is written in `docs/playbooks/tracker.md` only; `docs/playbooks/decompose.md` and `docs/playbooks/work-ticket.md` each link to it and do not restate it | The full rule is copied into the other playbooks, or they do not point to it | Reading the diff | reviewer |
| F9 | `git diff --name-only origin/main...HEAD` on the implementation branch | Only the three files under Write boundaries, so no script, hook or escaping function is added | An escaping helper or a hook is added to enforce the rule | Command output | worker |

Negative cases:

| Id | Input | Expected output | Wrong version it catches | Evidence type | Owner |
| --- | --- | --- | --- | --- | --- |
| F6 | A Workpad line is stored in link form, and the agent edits it quoting the bare text | The agent fetches the page, retries once with the stored text and writes the name coded. If that also fails, it stops and reports, and does not append a duplicate line or replace the page body | Retrying in a loop, giving up silently, or rewriting the whole page | Live edit on a throwaway ticket; reading the playbook for the second failure | worker |
| F7 | One call with two replacements, one of which matches nothing | The agent reads the `no_match` warning and treats that replacement as F6 does | A success response is taken to mean every replacement applied | Live edit and its warning | worker |

- **Needs judgment**: whether the playbook wording makes clear that a path is coded as a whole, and that any file name counts.

## Plan

> Owner's test: can it be reversed? Which choices may the worker make?

- **Work order**: one implementation ticket. 1. The rule in `docs/playbooks/tracker.md` (F1, F2, F3, F4). 2. The failed-match steps under its Workpad section (F6, F7). 3. Pointers in `docs/playbooks/decompose.md` (F1, F3) and `docs/playbooks/work-ticket.md` (F4, F5), linking and not restating (F8). 4. Confirm that only those three files changed (F9).
- **Write boundaries**: `docs/playbooks/tracker.md`, `docs/playbooks/decompose.md`, `docs/playbooks/work-ticket.md`.
- **Dependencies**: none.
- **Preferred method**: two or three sentences for each rule with one example; the worker chooses the wording and placement.
- **Risk**: low. The rule is a convention, so a missed backtick still links. F6 is what stops that from leaving a stale line.
- **Validation commands**: `node scripts/check-links.mjs`, plus the checks above, with the live calls listed in the pull request.
- **Release plan**: takes effect when the implementation pull request merges. Runs already started keep the playbooks they read.
