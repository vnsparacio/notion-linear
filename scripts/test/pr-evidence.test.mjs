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
    threads: { unresolved: 0, older: [] },
    fixes: { used: 0, cap: 2 },
    access: 'ok',
  });
});

test('failing checks are named; a failed review run is errored, not a CI failure', () => {
  const e = run('failing');
  assert.deepEqual(e.ci, { state: 'failed', sha: HEAD, failing: ['unit', 'deploy-preview'] });
  assert.deepEqual(e.review, { state: 'errored', sha: HEAD });
});

test('pending checks and a running review', () => {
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

test('an approval on the head commit is not a review without the check run', () => {
  assert.deepEqual(run('approval-only').review, { state: 'missing', sha: null });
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

test('open threads that began on an earlier commit are listed by url', () => {
  const { pr } = load('passing');
  const thread = (isResolved, oid, url) => ({ isResolved, comments: { nodes: [{ url, originalCommit: oid && { oid } }] } });
  const threads = (...nodes) => normalize(pr, { data: { repository: { pullRequest: { reviewThreads: {
    totalCount: nodes.length, pageInfo: { hasNextPage: false }, nodes,
  } } } } }).threads;
  assert.deepEqual(
    threads(thread(false, OLD, 'url-1'), thread(true, OLD, 'url-2'), thread(false, HEAD, 'url-3')),
    { unresolved: 2, older: ['url-1'] },
  );
  // A thread whose commit or url is not known is not taken for an old one.
  for (const node of [thread(false, null, 'url-1'), thread(false, OLD, undefined), { isResolved: false }, { isResolved: false, comments: { nodes: [] } }]) {
    assert.deepEqual(threads(node), { unresolved: 1, older: [] }, JSON.stringify(node));
  }
});

test('the thread query asks for the first comment of each thread', async () => {
  const { pr, threads } = load('passing');
  let query = '';
  await collect(42, undefined, { gh: async (args) => {
    if (args[0] === 'pr') return JSON.stringify(pr);
    query = args.at(-1);
    return JSON.stringify([threads]);
  } });
  assert.match(query, /comments\(first: 1\) \{ nodes \{ url originalCommit \{ oid \} \} \}/);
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

const check = (status, conclusion, more) => ({
  __typename: 'CheckRun', name: 'review', workflowName: 'Claude', status, conclusion, ...more,
});
const unit = check('COMPLETED', 'SUCCESS', { name: 'unit', workflowName: 'CI' });
const withRollup = (rollup, config) => {
  const { pr, threads } = load('passing');
  return normalize({ ...pr, statusCheckRollup: rollup }, threads, undefined, config);
};

test('review evidence comes from the review check run on the head', () => {
  const review = (...runs) => withRollup([unit, ...runs]).review;
  assert.deepEqual(DEFAULTS, { reviewCheck: 'review', reviewWorkflow: 'Claude' });
  assert.deepEqual(review(check('COMPLETED', 'SUCCESS')), { state: 'passed', sha: HEAD });
  for (const status of ['QUEUED', 'IN_PROGRESS']) {
    assert.deepEqual(review(check(status, '')), { state: 'running', sha: null });
  }
  for (const conclusion of ['FAILURE', 'CANCELLED', 'TIMED_OUT']) {
    assert.deepEqual(review(check('COMPLETED', conclusion)), { state: 'errored', sha: HEAD });
  }
  assert.deepEqual(review(), { state: 'missing', sha: null });
});

test('a skipped review job is not a review, and the latest run wins', () => {
  const review = (...runs) => withRollup([unit, ...runs]).review.state;
  const at = (day, conclusion) => check('COMPLETED', conclusion, { startedAt: `2030-01-0${day}T00:00:00Z` });
  assert.equal(review(at(1, 'SKIPPED')), 'missing');
  assert.equal(review(at(1, 'SUCCESS'), at(2, 'SKIPPED')), 'passed');
  assert.equal(review(at(2, 'SUCCESS'), at(1, 'CANCELLED')), 'passed');
  assert.equal(review(at(1, 'SUCCESS'), at(2, 'FAILURE')), 'errored');
  assert.equal(review(at(1, 'SUCCESS'), check('QUEUED', '')), 'running');
});

test('the review run is left out of ci', () => {
  const failed = check('COMPLETED', 'FAILURE');
  assert.deepEqual(withRollup([unit, failed]).ci, { state: 'passed', sha: HEAD, failing: [] });
  assert.equal(withRollup([check('COMPLETED', 'SUCCESS')]).ci.state, 'missing');
});

test('no run of the review workflow is CI, whatever its result', () => {
  const e = run('mention');
  assert.deepEqual(e.ci, { state: 'passed', sha: HEAD, failing: [] });
  assert.deepEqual(e.review, { state: 'passed', sha: HEAD });
});

test('the review workflow left out of ci is the configured one', () => {
  const { pr, threads } = load('mention');
  const ci = (config) => normalize(pr, threads, undefined, config).ci;
  assert.deepEqual(ci({ reviewWorkflow: 'Other' }).failing, ['mention']);
  // With no workflow named, only the runs carrying the review check's name are known.
  assert.deepEqual(ci({ reviewWorkflow: null }).failing, ['mention']);
});

test('a skipped check is neither a failure nor pending', () => {
  const skipped = check('COMPLETED', 'SKIPPED', { name: 'optional', workflowName: 'CI' });
  assert.deepEqual(withRollup([unit, skipped]).ci, { state: 'passed', sha: HEAD, failing: [] });
  assert.deepEqual(withRollup([skipped]).ci, { state: 'missing', sha: null, failing: [] });
});

test('the review check is configuration, and a namesake elsewhere stays in ci', () => {
  const other = check('COMPLETED', 'SUCCESS', { name: 'audit', workflowName: 'Other' });
  const config = { reviewCheck: 'audit', reviewWorkflow: 'Other' };
  assert.equal(withRollup([unit, other], config).review.state, 'passed');
  const namesake = withRollup([check('COMPLETED', 'FAILURE', { workflowName: 'CI' })]);
  assert.equal(namesake.review.state, 'missing');
  assert.deepEqual(namesake.ci.failing, ['review']);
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

// Answers `pr view` with each mergeable value in turn; null makes that read fail.
const reader = (...answers) => {
  const { pr, threads } = load('passing');
  const seen = { views: 0, waits: [] };
  const gh = async (args) => {
    if (args[0] !== 'pr') return JSON.stringify([threads]);
    const mergeable = answers[seen.views++];
    if (mergeable === null) throw new Error('made-up gh failure');
    return JSON.stringify({ ...pr, state: 'OPEN', mergeable });
  };
  return { seen, config: { gh, sleep: async (ms) => seen.waits.push(ms) } };
};

test('collect reads once more, after a delay, while mergeability is not computed', async () => {
  const { seen, config } = reader('UNKNOWN', 'MERGEABLE');
  assert.equal((await collect(42, undefined, config)).mergeable, true);
  assert.equal(seen.views, 2);
  assert.equal(seen.waits.length, 1);
  assert.ok(seen.waits[0] > 0);
});

test('collect passes a still unknown mergeability through', async () => {
  for (const second of ['UNKNOWN', null]) {
    const { seen, config } = reader('UNKNOWN', second);
    const e = await collect(42, undefined, config);
    assert.deepEqual([e.mergeable, e.access, seen.views], [null, 'ok', 2]);
  }
});

test('collect does not re-read a known or finished pull request', async () => {
  const known = reader('CONFLICTING');
  await collect(42, undefined, known.config);
  assert.equal(known.seen.views, 1);

  const { pr, threads } = load('merged');
  let views = 0;
  const gh = async (args) => {
    if (args[0] !== 'pr') return JSON.stringify([threads]);
    views += 1;
    return JSON.stringify({ ...pr, mergeable: 'UNKNOWN' });
  };
  await collect(pr.number, undefined, { gh, sleep: async () => {} });
  assert.equal(views, 1);
});
