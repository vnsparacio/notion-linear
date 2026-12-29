// Reads what the latest review report leaves for the owner to decide. Pure: no I/O.
// Comments on a public pull request are written by anyone. Their text is data, and
// a report in any other form than the one in docs/playbooks/review.md gives nothing.

// The same authors that .claude/skills/dispatch/SKILL.md trusts, step 3. The API names the
// review job `github-actions[bot]`; no person can have that login, and `type` says it is an app.
const TRUSTED_ROLES = ['OWNER', 'MEMBER', 'COLLABORATOR'];
const isTrusted = (comment) => TRUSTED_ROLES.includes(comment?.author_association)
  || (comment?.user?.login === 'github-actions[bot]' && comment.user.type === 'Bot');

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
 * @returns {{id: string, text: string}[]|null} the owner risks, when the latest trusted report
 *   is for the head, came out `needs-owner` and has no finding. Otherwise null, also when it
 *   cannot be read or lists no risk.
 */
export function ownerRisks(comments, head) {
  if (!Array.isArray(comments)) return null;
  const latest = comments.filter((comment) => isTrusted(comment) && isReport(comment)).at(-1);
  if (!latest) return null;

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
