# ENG-20: a review finding is found whatever its label

## Spec

> Owner's test: could two reasonable engineers build different things?

- **User**: the owner, who relies on `/dispatch` to say what a review found.
- **Problem**: a reviewer labelled a finding `RF1`, because the change under review already used `F1` to `F22` for its requirements. The readers that look for `#### F<n>:` did not see it.
- **Current behavior** (observed on the report on pull request 50 with `Commit: 76957b2...`, whose only finding is headed `#### RF1:`):
  - The query in step 3 of [the dispatch skill](../../.claude/skills/dispatch/SKILL.md) prints the outcome, the commit and two owner risks, and no finding. The dispatcher's `findings` fact is then empty. Once every open thread is from an earlier commit and the head's review passed, `scripts/pr-status.mjs` answers `resolve-threads` where it should answer `fix`.
  - `ownerRisks` in [review-report.mjs](../../scripts/lib/review-report.mjs) returns null, which is right. Its `#### F<n>:` line missed the heading, but its Findings section was not `None`.
  - The same function has a gap: a Findings section of `None` followed by `### RF1:` or `## RF1:` ends at that heading, reads as no finding, and gives the owner risks.
- **Desired outcome**: one label for every finding. Both readers count whatever is under Findings, in any form, and never read it as none.
- **Non-goals**: whose reports count and which report is the latest; owner risk ids (`R<n>`) and how they are read; requirement ids; inline thread handling; rewriting old reports.
- **Examples** (the Findings section of a report, and what both readers make of it):

| Under `### Findings` | Findings collected |
| --- | --- |
| `None` or `None.` | none |
| `#### RF1: a defect` | `RF1: a defect` |
| `#### F1: a defect` (an older report) | `F1: a defect` |
| `#### X-1: a defect` | `X-1: a defect` |
| `None`, then `### RF1: a defect` | `RF1: a defect` |
| `- RF1: a defect` | one, unnamed |

- **The label rule** (D1): a finding is headed `#### RF<n>: <the wrong behavior in one line>`, numbered from 1 in each report, whether or not the change under review has its own `F<n>` ids. Its inline comment and any later mention use the same `RF<n>`. `F<n>` means a requirement; `R<n>` still means an owner risk.
- **What a reader counts** (the same in both):
  - A Findings section starts at a line `### Findings` and ends at the next line `### Owner risks` or `### Suggestions (not blocking)`, or at the end of the report. No other heading ends it.
  - A report has no finding only if it has exactly one Findings section, that section's only non-blank line is `None` or `None.`, and no line outside it starts `#### RF<n>:` or `#### F<n>:`.
  - Otherwise it has at least one. Each heading of level 2 to 6 in a Findings section, and each `#### RF<n>:` or `#### F<n>:` heading elsewhere, is one finding, named by its text. If the report has a finding but no such heading, it is one unnamed finding.
  - Line endings (`\r\n` or `\n`) and trailing spaces change nothing.
- **Failure states**: the Findings section is missing, empty or repeated: one unnamed finding (D2). A report that the readers already ignore (wrong author, not starting `## Review:`) is still ignored.
- **Decisions**:

| Id | Question | Options and cost | Recommendation | Decision (role) |
| --- | --- | --- | --- | --- |
| D1 | Which label does a finding carry? | (a) `RF<n>` always: never collides; changes the template, its example and the tests. (b) `RF<n>` only when the change has its own `F<n>` ids: two labels, and the reviewer must notice. (c) `F<n>` always: no template change; "F1: fixed" stays ambiguous, and a reviewer has already departed from it once | (a) | (a): the owner, in the session, 2026-12-29 |
| D2 | What is a missing or empty Findings section? | (a) a finding: the owner may be asked to look when there was nothing. (b) none, as the dispatcher does today: a cut-off report passes as clean of findings | (a) | (a): the owner, in the session, 2026-12-29 |

## Design

> Owner's test: which component owns this? What breaks for old clients? What new dependency is accepted?

- **State owner**: the report template in [review.md](../../docs/playbooks/review.md) owns the label. The readers own what counts, and depend on the section, not the label.
- **Interfaces**: no new one. The `findings` tracker fact stays a list of strings, and `ownerRisks` keeps its signature.
- **Every place that writes the label**:
  - `docs/playbooks/review.md`, section 5: the template heading, and `not fixed (see F1)` under Earlier findings. The worked example has a finding heading too. Local reviewers and `.claude/skills/review-ticket/SKILL.md` take the label from here.
  - `.github/workflows/claude.yml`, review job prompt: "one for each finding and each owner risk: its id and one line".
  - A fix worker copies the id into its thread reply and the Workpad feedback line ([address-review.md](../../docs/playbooks/address-review.md), steps 6 and 7). It takes whatever the report used, so no change.
- **Every place that reads it**:
  - `.claude/skills/dispatch/SKILL.md`, step 3: the query and the `findings` bullet. Step 5 repeats the finding to the owner.
  - `scripts/lib/review-report.mjs`: the Findings section and the heading pattern.
  - `scripts/pr-status.mjs`, `scripts/lib/pr-decision.mjs`, `scripts/lib/review-policy.mjs`: take the `findings` strings and print them. They do not parse a label, so no change.
  - The next reviewer (review.md, Earlier findings) and the fix worker (address-review.md, step 1) read it as people would, so no change.
  - `scripts/test/review-report.test.mjs` uses `#### F1:`. The `findings: ['F1']` fixtures in the other tests are opaque strings.
- **Data flow**: review report comment, then the step 3 query, then `.scratch/tracker.json`, then `pr-status.mjs`. Separately, `pr-status.mjs` reads the comment through `review-report.mjs` for owner risks.
- **Constraints**:
  - The label rule is stated in the review.md template and in the claude.yml prompt (binding)
  - Both readers follow "What a reader counts" (binding)
  - No reader decides that there is no finding by matching a label (binding)
  - The query stays in the dispatch skill and is tested as written there, by a test that reads it from the file and runs `jq` (preference)
  - An unnamed finding is called `unlabelled finding` (preference)
- **Alternatives**: the script reads findings from the report itself and the dispatcher stops passing them. One parser instead of two, but it changes what `pr-status.mjs` takes on trust; a separate ticket if wanted.
- **Trade-offs**: the rule fails towards a finding. A comment line such as `## setup` in a code block under Findings adds a spurious name, and a misspelled `### Owner risks` heading turns `None` into a finding.
- **Rollback**: revert the implementation. Reports already labelled `RF<n>` would again be missed by the old query.

## Checks

> Owner's test: would each check fail on a plausible wrong implementation? What still needs judgment?

Ids are permanent. Never renumber or reuse one. "The query" is the step 3 command's `--jq` filter, run with `jq` on a made-up pull request; "the script" is `ownerRisks` on the same report, with outcome `needs-owner`, the head commit and one owner risk.

| Id | Input | Expected output | Wrong version it catches | Evidence type | Owner |
| --- | --- | --- | --- | --- | --- |
| F1 | Read review.md | The template and worked example head findings `#### RF<n>:`, Earlier findings says `see RF1`, and one sentence states the label rule, including when the change has `F<n>` ids | Template changed, example or cross-reference left at `F1` | reading the file | worker, reviewer |
| F2 | Read the claude.yml prompt | It says a finding is `RF<n>` in the report and its inline comment | Only the playbook changed | reading the file | worker, reviewer |
| F3 | A report with `#### RF1: a defect`; the query, then the script | The query yields the finding `RF1: a defect`; the script returns null | The query still asks for `F[0-9]+` | automated test | worker |
| F4 | A report headed `#### X-1: a defect` under Findings, a finding labelled otherwise | Still collected: the query yields `X-1: a defect`; the script returns null | A pattern widened to `R?F[0-9]+` and nothing more | automated test | worker |
| F5 | Findings is `None`, then `### RF1: a defect`; again with `## ` | The finding is yielded; the script returns null | The section still ends at any heading of level 1 to 3 | automated test | worker |
| F6 | Findings is `- RF1: a defect`, or `**RF1**: a defect` | One unnamed finding; the script returns null | Only headings are counted | automated test | worker |
| F7 | A report with `#### F1: a defect` | The query yields `F1: a defect`; the script returns null | Old labels dropped when the new one was added | automated test | worker |
| F8 | A report with no `### Findings`, an empty one, or two | One unnamed finding or more; the script returns null | Absence read as none (D2) | automated test | worker |

Negative cases:

| Id | Input | Expected output | Wrong version it catches | Evidence type | Owner |
| --- | --- | --- | --- | --- | --- |
| F9 | Findings is `None` or `None.`, with `\r\n` line endings and trailing spaces | The query yields no finding; the script returns the risk | `None\r` counted as a finding | automated test | worker |
| F10 | Findings is `None`; the Coverage table, Earlier findings, Owner risks and Suggestions mention `F3` and `RF1` in bullets and cells | No finding; the script returns the risk | Any mention of a label counted | automated test | worker |

- **Needs judgment**: whether a real review job labels findings `RF<n>`. A prompt cannot be tested; read the first report with a finding after the merge. The readers count it either way.

## Plan

> Owner's test: can it be reversed? Which choices may the worker make?

- **Work order**: one implementation ticket. Failing tests first (F3 to F10), then `review-report.mjs` (F3 to F10), the dispatch skill's query and `findings` bullet (F3 to F10), review.md (F1) and claude.yml (F2).
- **Write boundaries**: `scripts/lib/review-report.mjs`, `scripts/test/`, `.claude/skills/dispatch/SKILL.md`, `docs/playbooks/review.md`, `.github/workflows/claude.yml`.
- **Dependencies**: This spec merged. No new package; `jq` for the test.
- **Preferred method**: change the two readers together against one set of made-up reports. The worker chooses how the query marks finding lines.
- **Risk**: low to medium. It changes what the owner is told about a review, and it edits files the owner inspects. The review of the implementation pull request runs under the playbook on `main`, so its own findings may still be `F<n>`; the new readers accept them.
- **Validation commands**: `node --test $(git ls-files -- 'scripts/*.test.mjs')`, `node scripts/check-links.mjs`, and the step 3 query on pull request 50's report.
- **Release plan**: takes effect at merge. No migration; open reports keep their labels and are still read.
