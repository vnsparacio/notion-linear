import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DEFAULTS, collect, normalize } from '../lib/pr-evidence.mjs';

const HEAD = 'sha-head-made-up';
const OLD = 'sha-older-made-up';

const load = (name) => JSON.parse(readFileSync(new URL(`./fixtures/pr-evidence/${name}.json`, import.meta.url)));
const run = (name, tracker, config) => {
  const { pr, threads } = load(name);
  return normalize(pr, threads, tracker, config);
};

test('passing produces exactly the contract', () => {
  assert.deepEqual(run('passing'), {
    ticket: 'ENG-12', pr: 42, state: 'open', draft: false, head: HEAD, mergeable: true,
    writerActive: false, transfer: false,
    ci: { state: 'passed', sha: HEAD, failing: [] },
    review: { state: 'passed', sha: HEAD },
    threads: { unresolved: 0 },
    fixes: { used: 0, cap: 2 },
    access: 'ok',
  });
});

test('failing checks are named and changes are requested', () => {
  const e = run('failing');
  assert.deepEqual(e.ci, { state: 'failed', sha: HEAD, failing: ['unit', 'deploy-preview'] });
  assert.deepEqual(e.review, { state: 'changes_requested', sha: HEAD });
});

test('pending checks and a requested review', () => {
  const e = run('pending');
  assert.equal(e.ci.state, 'pending');
  assert.deepEqual(e.review, { state: 'running', sha: null });
  assert.equal(e.mergeable, null);
});

test('no checks is missing, never a pass', () => {
  const e = run('no-checks');
  assert.deepEqual(e.ci, { state: 'missing', sha: null, failing: [] });
  assert.deepEqual(e.review, { state: 'missing', sha: null });
  assert.equal(e.access, 'ok');
});

test('a review on an older commit reports that commit; other logins are ignored', () => {
  assert.deepEqual(run('stale-review').review, { state: 'passed', sha: OLD });
});

test('an unresolved thread stays unresolved after a later reply', () => {
  assert.equal(run('unresolved-thread').threads.unresolved, 1);
});

test('draft, conflicting, transition ticket id', () => {
  const e = run('draft');
  assert.equal(e.draft, true);
  assert.equal(e.mergeable, false);
  assert.equal(e.ticket, 'NL-12');
});

test('merged, ticket id from the title', () => {
  const e = run('merged');
  assert.equal(e.state, 'merged');
  assert.equal(e.ticket, 'NL-12');
});

const assertNoPass = (e) => {
  assert.equal(e.access, 'missing');
  assert.notEqual(e.ci.state, 'passed');
  assert.notEqual(e.review.state, 'passed');
};

test('a truncated payload is missing access, never a pass', () => {
  const e = run('truncated');
  assertNoPass(e);
  assert.equal(e.head, HEAD);
});

test('each missing or broken input is missing access', () => {
  const { pr, threads } = load('passing');
  const truncated = load('truncated').threads;
  for (const key of Object.keys(pr)) {
    const { [key]: _, ...partial } = pr;
    assertNoPass(normalize(partial, threads));
  }
  for (const bad of [null, {}, [], truncated, [truncated], { ...threads, errors: [{ message: 'made up' }] }]) {
    assertNoPass(normalize(pr, bad));
  }
  for (const bad of [null, undefined, 'x', []]) assertNoPass(normalize(bad, threads));
});

test('paginated thread pages are counted together', () => {
  const { pr } = load('passing');
  const page = (hasNextPage) => ({ data: { repository: { pullRequest: { reviewThreads: {
    totalCount: 2, pageInfo: { hasNextPage }, nodes: [{ isResolved: false }],
  } } } } });
  const e = normalize(pr, [page(true), page(false)]);
  assert.equal(e.access, 'ok');
  assert.equal(e.threads.unresolved, 2);
});

test('unclassifiable checks are unknown, and only skipped checks are not a pass', () => {
  const { pr, threads } = load('passing');
  const ci = (rollup) => normalize({ ...pr, statusCheckRollup: rollup }, threads).ci.state;
  const done = (conclusion) => ({ __typename: 'CheckRun', name: 'x', status: 'COMPLETED', conclusion });
  assert.equal(ci([done('SUCCESS'), done('SOMETHING_NEW')]), 'unknown');
  assert.equal(ci([done('SUCCESS'), {}]), 'unknown');
  assert.equal(ci([done('SKIPPED'), done('NEUTRAL')]), 'missing');
  assert.equal(ci([done('SUCCESS'), done('SKIPPED')]), 'passed');
});

test('reviewer and pass states are configuration', () => {
  const { pr, threads } = load('passing');
  const at = (day) => `2030-01-0${day}T00:00:00Z`;
  const by = (state, day, login = 'made-up-reviewer') => ({ author: { login }, state, commit: { oid: HEAD }, submittedAt: at(day) });
  const review = (reviews, config) => normalize({ ...pr, reviews }, threads, undefined, config).review.state;
  const reviewer = 'made-up-reviewer';
  const lenient = { reviewer, passStates: ['APPROVED', 'COMMENTED'] };
  assert.deepEqual(DEFAULTS.passStates, ['APPROVED']);
  assert.equal(review([by('COMMENTED', 1)], { reviewer }), 'changes_requested');
  assert.equal(review([by('COMMENTED', 1)], lenient), 'passed');
  assert.equal(review([by('CHANGES_REQUESTED', 1), by('COMMENTED', 2)], lenient), 'changes_requested');
  assert.equal(review([by('APPROVED', 1), by('DISMISSED', 2)], { reviewer }), 'missing');
  assert.equal(review([by('APPROVED', 1, 'Made-Up-Reviewer[bot]')], { reviewer }), 'passed');
});

test('tracker values pass through', () => {
  const e = run('passing', { writerActive: true, transfer: true, fixes: { used: 1, cap: 3 } });
  assert.deepEqual([e.writerActive, e.transfer, e.fixes], [true, true, { used: 1, cap: 3 }]);
});

test('collect makes one view call and one graphql call', async () => {
  const { pr, threads } = load('passing');
  const calls = [];
  const gh = async (args) => {
    calls.push(args.slice(0, 2).join(' '));
    return JSON.stringify(args[0] === 'pr' ? pr : [threads]);
  };
  assert.equal((await collect(42, undefined, { gh })).access, 'ok');
  assert.deepEqual(calls.sort(), ['api graphql', 'pr view']);
});

test('collect reports missing access when gh fails', async () => {
  const { pr, threads } = load('passing');
  for (const broken of ['pr', 'api']) {
    const gh = async (args) => {
      if (args[0] === broken) throw new Error('made-up gh failure');
      return JSON.stringify(args[0] === 'pr' ? pr : [threads]);
    };
    const e = await collect(42, undefined, { gh });
    assertNoPass(e);
    assert.equal(e.pr, 42);
  }
});
