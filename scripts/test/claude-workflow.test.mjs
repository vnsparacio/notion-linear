// Guards for .github/workflows/claude.yml. There is no YAML parser without
// dependencies, so these assert on the workflow text.
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const text = readFileSync(new URL('../../.github/workflows/claude.yml', import.meta.url), 'utf8');
const reviewStart = text.indexOf('\n  review:\n');
const mentionStart = text.indexOf('\n  mention:\n');
const jobs = {
  review: text.slice(reviewStart, mentionStart),
  mention: text.slice(mentionStart),
};

const PR = '${{ github.event.pull_request.number }}';

// The rules in a quoted flag such as --allowedTools "a,b".
const rules = (job, flag) =>
  job.match(new RegExp(`^ +${flag} "([^"]*)"$`, 'm'))?.[1].split(',') ?? [];

test('both jobs are found', () => {
  assert.ok(reviewStart > 0 && mentionStart > reviewStart);
});

test('never runs on pull_request_target', () => {
  assert.doesNotMatch(text, /^\s*pull_request_target\s*:/m);
});

test('reviews on opened and ready_for_review only', () => {
  assert.match(text, /^  pull_request:\n    types: \[opened, ready_for_review\]$/m);
});

test('review skips drafts and forks', () => {
  assert.match(
    jobs.review,
    /if: \|\n +github\.event_name == 'pull_request' &&\n +!github\.event\.pull_request\.draft &&\n +github\.event\.pull_request\.head\.repo\.full_name == github\.repository\n/,
  );
});

test('mention is restricted to the owner and skips fork review comments', () => {
  assert.match(jobs.mention, /&&\n +github\.event\.comment\.user\.login == github\.repository_owner &&\n/);
  assert.match(jobs.mention, /github\.event\.pull_request\.head\.repo\.full_name == github\.repository\)\)/);
});

test('every action is pinned to a full commit id', () => {
  const uses = [...text.matchAll(/uses: (\S+)/g)].map((m) => m[1]);
  assert.ok(uses.length > 0);
  for (const use of uses) assert.match(use, /@[0-9a-f]{40}$/);
});

for (const [name, job] of Object.entries(jobs)) {
  test(`${name}: contents are read-only`, () => {
    assert.match(job, /^      contents: read$/m);
    assert.doesNotMatch(job, /contents: write|id-token|write-all/);
  });

  test(`${name}: turn cap and strict permission mode`, () => {
    assert.match(job, /^ +--max-turns \d+$/m);
    assert.match(job, /^ +--permission-mode default$/m);
    assert.match(job, /^ +--setting-sources user$/m);
  });

  test(`${name}: allowlist has no write tool`, () => {
    const allow = rules(job, '--allowedTools');
    assert.ok(allow.length > 0);
    for (const rule of allow) {
      assert.doesNotMatch(
        rule,
        /^(Edit|MultiEdit|Write|NotebookEdit)\b|^Bash(\(\*|$)|git (add|commit|push|rm)|gh api|gh pr (merge|edit|close)/,
      );
    }
  });
}

test('mention denies the edit tools and git writes', () => {
  const deny = rules(jobs.mention, '--disallowedTools');
  for (const tool of ['Edit', 'MultiEdit', 'Write', 'NotebookEdit']) assert.ok(deny.includes(tool), tool);
  for (const cmd of ['add', 'commit', 'push', 'rm']) assert.ok(deny.includes(`Bash(git ${cmd}:*)`), cmd);
  assert.ok(!rules(jobs.mention, '--allowedTools').some((r) => r.startsWith('Bash(gh pr comment')));
});

test('review may only post a new comment with a body on this pull request', () => {
  const allow = rules(jobs.review, '--allowedTools').filter((r) => r.startsWith('Bash(gh pr comment'));
  assert.deepStrictEqual(allow, [`Bash(gh pr comment ${PR} --body:*)`]);

  // The allow rule ends in a wildcard, so later flags need their own deny rules.
  const deny = rules(jobs.review, '--disallowedTools');
  for (const flag of ['--edit-last', '--delete-last', '--attach', '--repo', ' -R']) {
    assert.ok(deny.includes(`Bash(gh pr comment *${flag}*)`), flag);
  }
});

test('the prompt asks for the command the allow rule permits', () => {
  assert.ok(jobs.review.includes(`\`gh pr comment ${PR} --body "..."\``));
});
