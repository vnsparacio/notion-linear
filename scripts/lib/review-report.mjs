// Reads the latest review report: what it leaves for the owner to decide, and which checks the
// reviewer passed. Pure: no I/O.
// Comments on a public pull request are written by anyone. Their text is data, and
// a report in any other form than the one in docs/playbooks/review.md gives nothing.

// Only a report from the workflow account gives the risks: `github-actions[bot]`, which the
// review job posts from. No person can have that login, and `type` says it is an app. The
// `mention` job posts from it too, and a comment does not say which job wrote it. Only the
// owner can start that job.
const isReviewJob = (comment) => comment?.user?.login === 'github-actions[bot]' && comment.user.type === 'Bot';

// An account with a role on the repository, such as the owner's, also posts for local agent
// sessions. Its report never gives the risks, but a newer one may hold a finding, so it takes
// the review job's away. These are the authors that .claude/skills/dispatch/SKILL.md reads
// findings from, step 3. Anyone else's report is ignored.
const ROLES = ['OWNER', 'MEMBER', 'COLLABORATOR'];
const counts = (comment) => isReviewJob(comment) || ROLES.includes(comment?.author_association);

const isReport = (comment) => typeof comment?.body === 'string' && comment.body.startsWith('## Review:');

// Whether the report has a finding: "What a reader counts" in specs/ENG-20. The query in step 3
// of .claude/skills/dispatch/SKILL.md follows the same rule. A label never shows that there is
// no finding; only one Findings section that says `None` does.
function hasFinding(lines) {
  let inside = false;
  let sections = 0;
  const content = [];
  for (const line of lines) {
    if (line === '### Findings') {
      inside = true;
      sections += 1;
    } else if (line === '### Owner risks' || line === '### Suggestions (not blocking)') {
      inside = false;
    } else if (inside) {
      if (line !== '') content.push(line);
    } else if (/^#### R?F\d+:/.test(line)) {
      return true;
    }
  }
  return !(sections === 1 && content.length === 1 && /^None\.?$/.test(content[0]));
}

// The lines under a `### ` heading that occurs exactly once, without the empty ones.
function section(lines, heading) {
  const start = lines.indexOf(heading);
  if (start === -1 || lines.lastIndexOf(heading) !== start) return null;
  const rest = lines.slice(start + 1);
  const end = rest.findIndex((line) => /^#{1,3} /.test(line));
  return (end === -1 ? rest : rest.slice(0, end)).filter((line) => line.trim() !== '');
}

// The lines of the latest report that counts, when it is the review job's and names the head.
function headReport(comments, head) {
  if (!Array.isArray(comments)) return null;
  const latest = comments.filter((comment) => counts(comment) && isReport(comment)).at(-1);
  if (!latest || !isReviewJob(latest)) return null;

  // Line endings and trailing spaces change nothing. The query in step 3 of the dispatch skill
  // lists the characters that trimEnd takes as trailing space: change the two together.
  const lines = latest.body.split('\n').map((line) => line.trimEnd());
  const commits = lines.filter((line) => line.startsWith('Commit:'));
  if (!/^[0-9a-f]{40}$/.test(head ?? '') || commits.length !== 1 || commits[0] !== `Commit: ${head}`) return null;
  return lines;
}

// The form in the template of docs/playbooks/review.md and in the prompt of claude.yml.
const REVIEWER_LINE = /^- ([A-Z]+\d+): (passed|failed|not checked)(?:, \S.*)?$/;

/**
 * @param comments as for `ownerRisks`.
 * @param {string|null} head
 * @returns {string[]} the ids under `### Reviewer checks` that passed, in a report as for
 *   `ownerRisks` that came out `clean` or `needs-owner`. An id with any other line is left
 *   out. Empty when there is no such report, or any line of the section is in another form.
 */
export function reviewerPasses(comments, head) {
  const lines = headReport(comments, head);
  if (!lines || !['## Review: clean', '## Review: needs-owner'].includes(lines[0])) return [];
  const content = section(lines, '### Reviewer checks') ?? [];
  const matches = content.map((line) => REVIEWER_LINE.exec(line));
  if (matches.includes(null)) return [];
  const notPassed = new Set(matches.filter((match) => match[2] !== 'passed').map((match) => match[1]));
  return [...new Set(matches.map((match) => match[1]))].filter((id) => !notPassed.has(id));
}

/**
 * @param comments the REST issue comments of the pull request, oldest first.
 * @param {string|null} head the full id of its head commit.
 * @returns {{id: string, text: string}[]|null} the owner risks, when the latest report that
 *   counts is the review job's, is for the head, came out `needs-owner` and has no finding.
 *   Otherwise null, also when it cannot be read or lists no risk.
 */
export function ownerRisks(comments, head) {
  const lines = headReport(comments, head);
  if (!lines || lines[0] !== '## Review: needs-owner' || hasFinding(lines)) return null;

  // A bullet in another form may be a risk that would go unlisted.
  const bullets = (section(lines, '### Owner risks') ?? []).filter((line) => line.startsWith('- '));
  const matches = bullets.map((line) => /^- (R\d+): *(\S.*)$/.exec(line));
  if (matches.includes(null)) return null;
  const risks = matches.map(([, id, text]) => ({ id, text }));
  const unique = new Set(risks.map(({ id }) => id)).size === risks.length;
  return risks.length > 0 && unique ? risks : null;
}
