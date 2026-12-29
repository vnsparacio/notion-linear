# ENG-25: a check the spec gives to the reviewer can be recorded as passed

## Spec

> Owner's test: could two reasonable engineers build different things?

- **User**: the owner, who relies on `/dispatch` to say when a pull request with a pinned spec is finished.
- **Problem**: a check that the spec gives to the reviewer has nowhere to be recorded as passed, so a finished pull request stays on hold.
- **Current behavior** (read in the code and on pull requests 57, 62 and 63 on 2026-12-29):
  - [review-policy.mjs](../../scripts/lib/review-policy.mjs) reports `uncovered: <ids>` unless each pinned id has a `coverage` entry that passed on the head. It does not know who owns a check.
  - `coverage` comes only from requirement lines in the pull request body, through step 3 of [the dispatch skill](../../.claude/skills/dispatch/SKILL.md).
  - Pull request 57: the spec gives F8 to the reviewer and the worker left it unticked. The review reported F8 passed, in its Coverage section, which no program reads. The policy, run on those facts, answers `hold` with `uncovered: F8`.
  - The same body names the commit once, above its lines. The step 3 query prints no requirement line for it, so a dispatcher that follows the skill would report all of F1 to F9 as uncovered.
  - Pull request 62: the spec gives F1 and F2 to "worker, reviewer". The worker recorded its own reading on the head, and the script counts such a line with no reviewer's result.
  - The Coverage section is a table in one report (62) and a list in others (57, 63), so it has no fixed form to read.
- **Desired outcome**: a reviewer-owned check that the reviewer passed on the head counts as covered. One the reviewer did not pass never does, whatever the pull request body says.
- **Non-goals**: checks only the owner can judge ("owner"), which keep today's rule; worker-only and CI checks; what a review outcome means; refreshing the body's lines after a fix round; rewriting old reports or bodies.
- **Examples** (recommended options below; `h` is the head):

| Spec owner of F8 | Body line on `h` | Trusted report on `h` | F8 |
| --- | --- | --- | --- |
| reviewer | unticked | `- F8: passed` | covered |
| reviewer | passed | no line | uncovered |
| worker, reviewer | passed | `- F8: passed` | covered |
| worker, reviewer | passed | no line | uncovered |
| reviewer | unticked | `- F8: not checked` | uncovered |
| worker | passed | anything | covered, as today |

- **Failure states**, each leaving the id uncovered or the pull request held:
  - No report, a report for another commit, or one that is `blocked` or `incomplete`.
  - No `### Reviewer checks` section or two of them, or a line in another form.
  - A newer report that counts replaces an older one, so its missing line removes the pass.
  - The dispatcher cannot say who owns an id: `spec-owners-unknown`.
  - A requirement line without its own full commit id: no entry is made from it.
- **Decisions**:

| Id | Question | Options and cost | Recommendation | Decision (role) |
| --- | --- | --- | --- | --- |
| D1 | Who records a reviewer-owned result, and where? | (a) The reviewer, in its report, which the script reads: the check stays independent; changes the report template, the review prompt and the script. (b) A line in the pull request body: the reviewer is read-only, so someone else copies or claims the result after the review. (c) Nobody: a `clean` or `needs-owner` report on the head covers these ids: smallest change, but `needs-owner` also allows a requirement with no passing check, so an unproven one can count | (a) | `open` |
| D2 | What does a check shared by "worker, reviewer" need? | (a) Both results: a worker cannot pass it alone; a pull request with no readable report is held. (b) Either: as today for the worker; the reviewer's part is never enforced. (c) The reviewer's only: the worker's line becomes noise | (a) | `open` |
| D3 | Whose report counts? | (a) Only the CI review job's account, as for owner risks: without that job, or after a newer report from another account, the id stays uncovered and the owner settles it. (b) Also accounts with a role on the repository: local reviews work, but workers post from the same account, so a worker could pass its own check | (a) | `open` |
| D4 | The body names the commit once for all lines. What does the dispatcher do? | (a) Copies only lines that carry their own commit, and lists the others for the owner: the hold is visible; the owner edits the body or spends a fix round. (b) Applies the one commit to every line: no hold, but it must guess which lines the sentence covers, and a stale sentence passes checks that never ran on the head | (a) | `open` |

## Design

> Owner's test: which component owns this? What breaks for old clients? What new dependency is accepted?

Written for the recommended options. Another answer changes this section and the checks before approval.

- **State owner**: the pinned spec's Owner column says who owns a check. The worker's result lives on the body line, the reviewer's in its report. `pr-status.mjs` only reads them.
- **Interfaces**:
  - Report: a new `### Reviewer checks` section between Coverage and Findings. One line for each of the ticket's ids that the spec gives to the reviewer: `- F8: passed`, `- F8: failed` or `- F8: not checked`, each optionally followed by `, <what was read>`. `None` when there are none.
  - Tracker fact: `spec.owners`, the Owner cell of each pinned id, copied as written, such as `{"F1": "worker, reviewer"}`.
  - An id needs a report line if its cell has the word `reviewer`, and a body line unless its cell is `reviewer` alone.
  - Output: the reason stays `uncovered: <ids>`. `spec-owners-unknown` is new.
  - Old clients: tracker facts without `owners` are held, and reports without the section cover no reviewer check until a new review.
- **Every place that writes a result**:
  - `docs/playbooks/work-ticket.md`, step 5 (Workpad line) and step 6 (body line, under `.github/pull_request_template.md`): the worker. No line for a `reviewer`-only id.
  - `docs/playbooks/address-review.md`, step 6: re-runs validation, and does not say to update the lines.
  - `docs/playbooks/review.md`, sections 4 and 5: the reviewer's report. `.claude/skills/review-ticket/SKILL.md` only points to it.
  - `.github/workflows/claude.yml`, the review job prompt: the CI reviewer.
  - `specs/ENG-17`: a tally of results on the ticket, not yet built.
- **Every place that reads one**:
  - `.claude/skills/dispatch/SKILL.md`, step 3: the query and the `coverage` bullet. Step 5 reports `uncovered:`.
  - `scripts/pr-status.mjs` (checks the facts' types, reads the report), `scripts/lib/review-policy.mjs` (decides `uncovered`), `scripts/lib/review-report.mjs` (reads reports).
  - `scripts/test/`: `review-policy`, `pr-status`, `review-report` and `review-findings` tests.
  - The reviewer reads the body's lines as claims (review.md, step 1); the fix worker and the owner read the report. No change.
- **Data flow**: the worker writes body lines. The reviewer posts the report. The dispatcher copies body lines and Owner cells into the tracker facts. The script reads the report itself and combines the two.
- **Constraints**:
  - A body line never covers a `reviewer`-only id (binding)
  - The script reads the reviewer's result from the report itself; no agent copies it into the tracker facts (binding)
  - A report result counts only if the report is for the head, `clean` or `needs-owner`, and from an author D3 allows (binding)
  - An id whose owner is not known is never covered (binding)
  - A body line that did not pass on the head still leaves its id uncovered (binding)
  - The line form is stated in the review.md template and the claude.yml prompt (binding)
  - The dispatcher reads Owner cells with one command in the skill, from the spec at the pin (preference)
- **Alternatives**: parsing the Coverage table, which comes out as a table or a list; making every check the worker's, which drops the independent check.
- **Trade-offs**: two places hold results. A shared or reviewer check is uncovered until the review has run.
- **Rollback**: revert the implementation. Nothing is stored, and reports with the extra section are read as before.

## Checks

> Owner's test: would each check fail on a plausible wrong implementation? What still needs judgment?

Ids are permanent. Never renumber or reuse one. A "trusted report" is one D3 allows, for the head, `needs-owner` or `clean`. Every check here is the worker's, so the implementation is not held by the gap it closes.

| Id | Input | Expected output | Wrong version it catches | Evidence type | Owner |
| --- | --- | --- | --- | --- | --- |
| F1 | A `reviewer` id with no body line; a trusted report with `- F8: passed, read the diff` | Covered | The body line is still required | automated test | worker |
| F3 | A "worker, reviewer" id: both passed; then only the body line; then only the report line | Covered; uncovered; uncovered | Either one is enough | automated test | worker |
| F8 | A `worker` id and a `CI` id, with and without a report | As today | Every id now needs a report | automated test | worker |
| F9 | The dispatch skill's owner command on the pinned specs ENG-20 and ENG-8 | ENG-20 F1 is "worker, reviewer" and F3 "worker"; ENG-8 F8 is "reviewer" | Wrong column, or `checks.md` missed for a single-file spec | command output | worker |
| F11 | A report filled in from the review.md template; the claude.yml prompt | The reader gets its results; both state the line form | The template and reader disagree, or only the playbook changed | automated test, reading the file | worker |
| F12 | Pull request 57's facts: body lines F1 to F7 and F9 with their commit, F8 owned by `reviewer`, a report with `- F8: passed` | No `uncovered:`; the owner decision and the path reasons remain | The hold moves to another reason | automated test | worker |

Negative cases:

| Id | Input | Expected output | Wrong version it catches | Evidence type | Owner |
| --- | --- | --- | --- | --- | --- |
| F2 | A `reviewer` id with a passed body line and no report line | `uncovered: F8` | The worker's claim counts | automated test | worker |
| F4 | A report line `failed` or `not checked`; two lines for the id, one not passed; a failed body line beside a passed report line | Uncovered | Any passed line wins | automated test | worker |
| F5 | A report for an older commit; `blocked`; `incomplete`; no section; two sections; `F8 passed` without the form | Uncovered | A loose match on the id and "passed" | automated test | worker |
| F6 | A passed line in a report from an account with a role, or from anyone else; a newer report from a role account after a trusted one | Uncovered | Any comment that starts `## Review:` counts | automated test | worker |
| F7 | Tracker facts with a pin and ids but no `owners`, or an id missing from it | `hold` with `spec-owners-unknown` | A missing owner is read as `worker` | automated test | worker |
| F10 | The step 3 query and coverage rule on a body that names the commit once and on no line | No coverage entry, so `uncovered:`, and the owner is told which lines lack a commit | The dispatcher fills in the commit | command output, reading the file | worker |

- **Needs judgment**: whether a real review job writes the section in the form given. A prompt cannot be tested; read the first report after the merge. A wrong form leaves the id uncovered.

## Plan

> Owner's test: can it be reversed? Which choices may the worker make?

- **Work order**: one implementation ticket. Failing tests first (F1 to F8, F12). Then `review-report.mjs` and `review-policy.mjs` (F1 to F8, F12), the dispatch skill (F9, F10), and review.md and claude.yml (F11).
- **Write boundaries**: `scripts/`, `.claude/skills/dispatch/SKILL.md`, `docs/playbooks/review.md`, `docs/playbooks/work-ticket.md`, `.github/workflows/claude.yml`.
- **Dependencies**: this spec merged, with D1 to D4 answered. No new package.
- **Preferred method**: read the reviewer lines beside `ownerRisks`, with the same author and head rules. The worker chooses names and test layout.
- **Risk**: medium. It loosens a hold, and it edits files the owner inspects. Accepted by approving: a reviewer that writes `passed` without reading is believed; the dispatcher can copy an Owner cell wrongly.
- **Validation commands**: `node --test $(git ls-files -- 'scripts/*.test.mjs')`, `node scripts/check-links.mjs`.
- **Release plan**: takes effect at merge. The implementation pull request is reviewed under the old playbook. An open pull request with a reviewer check needs a new review.
