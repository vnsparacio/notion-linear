// Reads what the latest review report leaves for the owner to decide. Pure: no I/O.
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

// The lines under a `### ` heading that occurs exactly once, without the empty ones.
function section(lines, heading) {
  const start = lines.indexOf(heading);
  if (start === -1 || lines.lastIndexOf(heading) !== start) return null;
  const rest = lines.slice(start + 1);
  const end = rest.findIndex((line) => /^#{1,3} /.test(line));
  return (end === -1 ? rest : rest.slice(0, end)).filter((line) => line.trim() !== '');
}

/**
 * @param comments the REST issue comments of the pull request, oldest first.
 * @param {string|null} head the full id of its head commit.
 * @returns {{id: string, text: string}[]|null} the owner risks, when the latest report that
 *   counts is the review job's, is for the head, came out `needs-owner` and has no finding.
 *   Otherwise null, also when it cannot be read or lists no risk.
 */
export function ownerRisks(comments, head) {
  if (!Array.isArray(comments)) return null;
  const latest = comments.filter((comment) => counts(comment) && isReport(comment)).at(-1);
  if (!latest || !isReviewJob(latest)) return null;

  const lines = latest.body.split(/\r?\n/);
  const commits = lines.filter((line) => line.startsWith('Commit:'));
  if (lines[0] !== '## Review: needs-owner') return null;
  if (!/^[0-9a-f]{40}$/.test(head ?? '') || commits.length !== 1 || commits[0] !== `Commit: ${head}`) return null;

  const findings = section(lines, '### Findings');
  if (findings?.length !== 1 || !/^None\.?$/.test(findings[0])) return null;
  if (lines.some((line) => /^#### F\d+:/.test(line))) return null;

  // A bullet in another form may be a risk that would go unlisted.
  const bullets = (section(lines, '### Owner risks') ?? []).filter((line) => line.startsWith('- '));
  const matches = bullets.map((line) => /^- (R\d+): *(\S.*)$/.exec(line));
  if (matches.includes(null)) return null;
  const risks = matches.map(([, id, text]) => ({ id, text }));
  const unique = new Set(risks.map(({ id }) => id)).size === risks.length;
  return risks.length > 0 && unique ? risks : null;
}
