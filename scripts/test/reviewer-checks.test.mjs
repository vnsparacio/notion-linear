// A check the spec gives to the reviewer (specs/ENG-25, F1 to F12). The reviewer's result is
// read from its report by the script's reader, then judged by the policy. The dispatch skill's
// commands and the two places that state the line form are read from their files.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { decide } from '../lib/pr-decision.mjs';
import { applyPolicy } from '../lib/review-policy.mjs';
import { reviewerPasses } from '../lib/review-report.mjs';
import { classify } from '../lib/risk.mjs';

const read = (path) => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');
const ROOT = fileURLToPath(new URL('../..', import.meta.url));

const HEAD = 'a'.repeat(40);
const OLD = 'b'.repeat(40);
const base = JSON.parse(read('scripts/test/fixtures/pr-decision/base.json'));
const evidence = {
  ...base, head: HEAD, ci: { ...base.ci, sha: HEAD }, review: { ...base.review, sha: HEAD },
};

const report = ({ outcome = 'clean', commit = HEAD, lines = ['- F8: passed'], sections = 1 } = {}) => [
  `## Review: ${outcome}`, '', `Commit: ${commit}`, '',
  '### Coverage', '', '- F8: read', '',
  ...Array(sections).fill(['### Reviewer checks', '', ...lines, '']).flat(),
  '### Findings', '', 'None', '', '### Owner risks', '', 'None',
].join('\n');
const BOT = { user: { login: 'github-actions[bot]', type: 'Bot' }, author_association: 'NONE' };
const person = (author_association) => ({ user: { login: 'made-up', type: 'User' }, author_association });
const by = (author, body = report()) => ({ ...author, body });
const trusted = (options) => [by(BOT, report(options))];

const entry = (id, result = 'passed', commit = HEAD) => ({ id, check: `made-up ${id}`, result, commit });
const eligible = classify([{ path: 'scripts/test/fixtures/made-up.json', status: 'modified', patch: '@@ -1 +1 @@\n-1\n+2' }]);

// `owners` gives the ids. `coverage` is what the dispatcher copies from the body.
function judge(owners, coverage, comments, { risk = eligible, change = {}, ids = Object.keys(owners ?? {}) } = {}) {
  const e = { ...evidence, ...change, reviewerPassed: reviewerPasses(comments, HEAD) };
  const spec = { pin: '1'.repeat(40), requirements: ids, changed: false, coverage, ...(owners ? { owners } : {}) };
  return applyPolicy(e, decide(e), risk, spec);
}
const covered = (result, label = 'covered') => assert.deepEqual(
  [result.next, result.reasons], ['merge-ready', ['all-checks-passed']], label,
);
const uncovered = (result, label, ids = 'F8') => {
  assert.equal(result.next, 'hold', label);
  assert.deepEqual(result.reasons, [`uncovered: ${ids}`], label);
};

const REVIEWER = { F8: 'reviewer' };
const SHARED = { F8: 'worker, reviewer' };

test('F1: a reviewer id needs no body line, only a trusted report', () => {
  for (const line of ['- F8: passed', '- F8: passed, read the diff']) {
    for (const outcome of ['clean', 'needs-owner']) {
      covered(judge(REVIEWER, [], trusted({ outcome, lines: [line] })), line);
    }
  }
});

test('F2: a passed body line never covers a reviewer id', () => {
  uncovered(judge(REVIEWER, [entry('F8')], []), 'no report');
  uncovered(judge(REVIEWER, [entry('F8')], trusted({ lines: ['None'] })), 'no line');
  uncovered(judge(REVIEWER, [entry('F8')], null), 'comments that cannot be read');
});

test('F3: a shared id needs both results', () => {
  covered(judge(SHARED, [entry('F8')], trusted()));
  uncovered(judge(SHARED, [entry('F8')], trusted({ lines: ['None'] })), 'body only');
  uncovered(judge(SHARED, [], trusted()), 'report only');
});

test('F4: any result that did not pass wins', () => {
  for (const lines of [
    ['- F8: failed'], ['- F8: not checked'], ['- F8: not checked, no run'],
    ['- F8: passed', '- F8: failed'], ['- F8: not checked', '- F8: passed'],
  ]) {
    uncovered(judge(REVIEWER, [], trusted({ lines })), lines.join(' | '));
  }
  uncovered(judge(REVIEWER, [entry('F8', 'failed')], trusted()), 'a failed body line');
  uncovered(judge(SHARED, [entry('F8'), entry('F8', 'failed')], trusted()), 'a failed body line, shared');
});

test('F5: an unusable report, or a line in another form, gives nothing', () => {
  for (const [label, options] of Object.entries({
    'an older commit': { commit: OLD },
    blocked: { outcome: 'blocked' },
    incomplete: { outcome: 'incomplete' },
    'no section': { sections: 0 },
    'two sections': { sections: 2 },
    'no bullet': { lines: ['F8 passed'] },
    'no colon': { lines: ['- F8 passed'] },
    'another word': { lines: ['- F8: passed with notes'] },
    'no comma': { lines: ['- F8: passed (read)'] },
    'a second line in another form': { lines: ['- F8: passed', 'F8: failed'] },
    'None beside a line': { lines: ['None', '- F8: passed'] },
  })) {
    uncovered(judge(REVIEWER, [], trusted(options)), label);
  }
});

test('F6: only the review job\'s report counts', () => {
  for (const author of [person('OWNER'), person('MEMBER'), person('COLLABORATOR'), person('NONE')]) {
    uncovered(judge(REVIEWER, [], [by(author)]), author.author_association);
  }
  for (const role of ['OWNER', 'MEMBER', 'COLLABORATOR']) {
    uncovered(judge(REVIEWER, [], [by(BOT), by(person(role))]), `a newer report from ${role}`);
  }
  covered(judge(REVIEWER, [], [by(BOT), by(person('NONE'), report({ lines: ['- F8: failed'] }))]));
  uncovered(judge(REVIEWER, [], [by(BOT), by(BOT, report({ lines: ['None'] }))]), 'a newer report without the line');
});

test('F7: an id whose owner is not known is never covered', () => {
  for (const owners of [undefined, {}, { F1: 'worker' }, { F1: 'worker', F8: ' ' }]) {
    const result = judge(owners, [entry('F1'), entry('F8')], trusted(), { ids: ['F1', 'F8'] });
    assert.equal(result.next, 'hold', JSON.stringify(owners));
    assert.ok(result.reasons.includes('spec-owners-unknown'), JSON.stringify(result.reasons));
  }
});

test('F8: a worker or CI id is judged as before, with or without a report', () => {
  const owners = { F1: 'worker', F2: 'CI' };
  for (const comments of [[], trusted({ lines: ['- F1: failed'] }), trusted({ sections: 0 })]) {
    covered(judge(owners, [entry('F1'), entry('F2')], comments));
    uncovered(judge(owners, [entry('F1'), entry('F2', 'failed')], comments), 'F2 failed', 'F2');
    uncovered(judge(owners, [], trusted({ lines: ['- F1: passed', '- F2: passed'] })), 'report only', 'F1, F2');
  }
});

const skill = read('.claude/skills/dispatch/SKILL.md');

test('F9: the owner command reads the Owner cell, from checks.md or a single-file spec', () => {
  const block = [...skill.matchAll(/^```bash\n([\s\S]*?)^```$/gm)].map((m) => m[1]).find((b) => b.includes('awk'));
  assert.ok(block, 'the skill has the command');
  const owners = (dir, ids) => JSON.parse(execFileSync('bash', ['-c', block
    .replace(/^pin=.*$/m, 'pin=HEAD')
    .replace(/^dir=.*$/m, `dir=${dir}`)
    .replace(/^ids=.*$/m, `ids="${ids}"`)], { cwd: ROOT, encoding: 'utf8' }));
  assert.deepEqual(owners('specs/ENG-20', 'F1, F3'), { F1: 'worker, reviewer', F3: 'worker' });
  assert.deepEqual(owners('specs/ENG-8', 'F8'), { F8: 'reviewer' });
  // A spec with a checks.md of its own.
  assert.deepEqual(owners('specs/ENG-17', 'F1'), { F1: 'worker' });
});

test('F10: a body that names the commit once gives no entry, and its lines are listed', () => {
  const query = /gh pr view <n> --json body,comments --jq '([^']+)'/.exec(skill)[1];
  const body = [
    `Every check ran on \`${HEAD}\`.`,
    '- [x] F1: made-up, passed.',
    '- F2: made-up, passed, on abcdef0',
    `- [x] F3: made-up, passed, on ${HEAD}`,
    'F1 and F2 are the worker\'s own reading.',
  ].join('\n');
  const out = execFileSync('jq', ['-r', query], { input: JSON.stringify({ body, comments: [] }), encoding: 'utf8' })
    .trimEnd().split('\n');
  assert.deepEqual(out, [
    'no commit: - [x] F1: made-up, passed.',
    'no commit: - F2: made-up, passed, on abcdef0',
    `- [x] F3: made-up, passed, on ${HEAD}`,
  ]);
  assert.match(skill, /A `no commit:` line gives no entry/);
  assert.match(skill, /never fill in a commit/i);
});

test('F11: the template is read, and the template and the CI prompt state the line form', () => {
  const template = /^```markdown\n(## Review: <[\s\S]*?)^```$/m.exec(read('docs/playbooks/review.md'))[1];
  const form = '- F<n>: <passed | failed | not checked>, <what was read>';
  assert.ok(template.includes(`### Reviewer checks\n\n${form}\n`), 'the template has the section');
  const filled = template
    .replace(/^## Review: .*$/m, '## Review: clean')
    .replace('<head commit>', HEAD)
    .replace(form, '- F8: passed, read the diff\n- F9: not checked, needs a run');
  assert.deepEqual(reviewerPasses([by(BOT, filled)], HEAD), ['F8']);

  const workflow = read('.github/workflows/claude.yml');
  for (const text of ['### Reviewer checks', '- F8: passed', '- F8: failed', '- F8: not checked', ', <what was read>']) {
    assert.ok(workflow.includes(text), text);
  }
});

test('F12: pull request 57\'s facts are no longer uncovered; the other reasons remain', () => {
  const ids = ['F1', 'F2', 'F3', 'F4', 'F5', 'F6', 'F7', 'F8', 'F9'];
  const owners = Object.fromEntries(ids.map((id) => [id, id === 'F8' ? 'reviewer' : 'worker']));
  const coverage = ids.filter((id) => id !== 'F8').map((id) => entry(id));
  const risk = classify([{ path: 'docs/playbooks/review.md', status: 'modified', patch: '@@ -1 +1 @@\n-a\n+b' }]);
  const change = { threads: { unresolved: 1 }, ownerRisks: [{ id: 'R1', text: 'made-up' }] };
  const comments = trusted({ outcome: 'needs-owner' });
  assert.deepEqual(judge(owners, coverage, comments, { risk, change }), {
    next: 'needs-human',
    policy: 'needs-human',
    reasons: ['owner-decision: R1', 'workflow: docs/playbooks/review.md'],
  });
});
