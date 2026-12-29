import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { decide } from '../lib/pr-decision.mjs';
import { applyPolicy, STRICTNESS } from '../lib/review-policy.mjs';
import { classify } from '../lib/risk.mjs';

const load = (name) =>
  JSON.parse(readFileSync(new URL(`./fixtures/pr-decision/${name}.json`, import.meta.url), 'utf8'));
const evidence = load('base');
const { head } = evidence;
const OLD = '9f8e7d6-fake-old';

const covered = (id, commit = head) => ({ id, check: `made-up test ${id}`, result: 'passed', commit });
const spec = {
  pin: '1'.repeat(40),
  requirements: ['F1', 'F2'],
  coverage: [covered('F1'), covered('F2')],
  changed: false,
  owners: { F1: 'worker', F2: 'worker' },
};
const NO_SPEC = { required: false };

const eligible = classify([{ path: 'scripts/test/fixtures/made-up.json', status: 'modified', patch: '@@ -1 +1 @@\n-1\n+2' }]);
const workflow = classify([{ path: '.github/workflows/ci.yml', status: 'modified', patch: '@@ -1 +1 @@\n-a\n+b' }]);
const weakened = classify([{
  path: 'src/made-up.test.js',
  status: 'modified',
  patch: '@@ -1,2 +1 @@\n test("x", () => {\n-  assert.equal(f(), 1);',
}]);
const intent = classify([{ path: 'specs/ENG-1/spec.md', status: 'modified', patch: '@@ -1 +1 @@\n-a\n+b' }]);
const unclassified = classify([{ path: 'src/made-up.js', status: 'modified', patch: '@@ -1 +1 @@\n-a\n+b' }]);

const READY = { next: 'merge-ready', reason: 'all-checks-passed' };
// The whole pipeline, as pr-status runs it. Fields given replace those of a complete, passing change.
// Counted, not defaulted: an explicit `undefined` has to reach the policy.
const judge = (...given) => {
  const [change, risk, facts] = [...given, ...[{}, eligible, spec].slice(given.length)];
  const e = { ...evidence, ...change };
  return applyPolicy(e, decide(e), risk, facts);
};
const outcome = ({ next, policy }) => [next, policy];

test('the fixtures have the risk class they are named for', () => {
  assert.deepEqual(
    [eligible, workflow, weakened, intent, unclassified].map((r) => r.class),
    ['eligible', 'needs-owner', 'needs-owner', 'needs-owner', 'unclassified'],
  );
});

// Never looser.

const DECISIONS = {
  'merge-ready': 'all-checks-passed',
  verify: 'review-missing',
  wait: 'ci-pending',
  fix: 'ci-failed',
  'needs-human': 'access-missing',
  hold: 'draft',
  closed: 'merged',
};

test('the strictness order holds every decision value once, merge-ready loosest', () => {
  assert.deepEqual(STRICTNESS, ['merge-ready', 'verify', 'wait', 'fix', 'needs-human', 'hold', 'closed']);
  assert.deepEqual([...STRICTNESS].sort(), Object.keys(DECISIONS).sort());
  for (const { expected } of load('cases')) assert.ok(STRICTNESS.includes(expected.next), expected.next);
});

for (const [next, reason] of Object.entries(DECISIONS)) {
  test(`the policy never loosens ${next}`, () => {
    const changes = [
      {},
      { ci: { state: 'failed', sha: head, failing: ['unit'] } },
      { ci: { state: 'unknown', sha: null, failing: [] } },
      { review: { state: 'passed', sha: OLD } },
      { threads: { unresolved: 1 }, fixes: { used: 2, cap: 2 } },
      { findings: ['F1'] },
    ];
    const risks = [eligible, workflow, weakened, unclassified, { class: 'unknown', reasons: [] }, undefined];
    const specs = [spec, NO_SPEC, undefined, null, { ...spec, changed: true }, { ...spec, coverage: [] }];
    for (const change of changes) for (const risk of risks) for (const facts of specs) {
      const result = applyPolicy({ ...evidence, ...change }, { next, reason }, risk, facts);
      const label = JSON.stringify({ change, risk, facts, result });
      assert.ok(STRICTNESS.indexOf(result.next) >= STRICTNESS.indexOf(next), label);
      if (next === 'merge-ready') continue;
      // It keeps the action it already had, and its reason stays first.
      assert.equal(result.next, next, label);
      assert.equal(result.reasons[0], reason, label);
    }
  });
}

test('a decision outside the order is refused', () => {
  assert.throws(() => applyPolicy(evidence, { next: 'made-up', reason: 'x' }, eligible, spec), TypeError);
});

test('a finished pull request is not judged', () => {
  assert.deepEqual(judge({ state: 'merged' }, workflow, undefined), { next: 'closed', policy: 'none', reasons: ['merged'] });
});

// Row 1: something is missing.

test('row 1: no word about a spec is a missing spec', () => {
  for (const facts of [undefined, null, {}, { required: true }, 'F1', [], { required: 'false' }]) {
    assert.deepEqual(judge({}, eligible, facts), { next: 'hold', policy: 'hold', reasons: ['spec-missing'] }, JSON.stringify(facts));
  }
});

test('row 1: a ticket that says it needs no spec is not held for one', () => {
  assert.deepEqual(outcome(judge({}, eligible, NO_SPEC)), ['merge-ready', 'recommend']);
});

test('row 1: "no spec needed" does not switch off a spec that is there', () => {
  const partial = { required: false, requirements: ['F1'] };
  assert.deepEqual(judge({}, eligible, partial).reasons.slice(0, 2), ['spec-pin-missing', 'spec-change-unknown']);
  assert.equal(judge({}, eligible, { ...spec, required: false, coverage: [] }).next, 'hold');
  assert.equal(judge({}, eligible, { required: false, changed: true }).next, 'hold');
});

test('row 1: a missing or malformed part of the spec is named', () => {
  for (const [patch, reason] of [
    [{ pin: undefined }, 'spec-pin-missing'],
    [{ pin: 'main' }, 'spec-pin-missing'],
    [{ pin: '1'.repeat(7) }, 'spec-pin-missing'],
    [{ requirements: undefined }, 'spec-requirements-missing'],
    [{ requirements: [] }, 'spec-requirements-missing'],
    [{ requirements: ['F1', ''] }, 'spec-requirements-missing'],
    [{ requirements: 'F1' }, 'spec-requirements-missing'],
    [{ changed: undefined }, 'spec-change-unknown'],
    [{ changed: 'no' }, 'spec-change-unknown'],
  ]) {
    assert.deepEqual(judge({}, eligible, { ...spec, ...patch }), { next: 'hold', policy: 'hold', reasons: [reason] }, reason);
  }
});

test('row 1: stale, incomplete or unknown evidence holds even if the decision missed it', () => {
  for (const [change, reason] of [
    [{ ci: { state: 'passed', sha: OLD, failing: [] } }, 'ci-stale'],
    [{ ci: { state: 'failed', sha: OLD, failing: ['unit'] } }, 'ci-stale'],
    [{ ci: { state: 'unknown', sha: null, failing: [] } }, 'ci-unknown'],
    [{ ci: { state: 'missing', sha: null, failing: [] } }, 'ci-missing'],
    [{ ci: { state: 'pending', sha: head, failing: [] } }, 'ci-pending'],
    [{ review: { state: 'passed', sha: OLD } }, 'review-stale'],
    [{ review: { state: 'missing', sha: null } }, 'review-missing'],
    [{ review: { state: 'errored', sha: head } }, 'review-errored'],
    [{ review: { state: 'running', sha: null } }, 'review-running'],
    [{ access: 'missing' }, 'access-missing'],
  ]) {
    assert.deepEqual(
      applyPolicy({ ...evidence, ...change }, READY, eligible, spec),
      { next: 'hold', policy: 'hold', reasons: [reason] },
      reason,
    );
  }
});

test('row 1: a risk that could not be computed holds', () => {
  for (const risk of [undefined, null, {}, { class: 'unknown', reasons: [] }]) {
    assert.deepEqual(judge({}, risk), { next: 'hold', policy: 'hold', reasons: ['risk-unknown'] });
  }
});

// Row 2: a failed check or a confirmed defect.

test('row 2: a failed check or an open thread keeps its repair budget', () => {
  const failed = { ci: { state: 'failed', sha: head, failing: ['unit'] } };
  const spent = { fixes: { used: 2, cap: 2 } };
  assert.deepEqual(judge(failed), { next: 'fix', policy: 'fix', reasons: ['ci-failed'] });
  assert.deepEqual(judge({ threads: { unresolved: 1 } }), { next: 'fix', policy: 'fix', reasons: ['unresolved-threads'] });
  assert.deepEqual(judge({ ...failed, ...spent }), { next: 'needs-human', policy: 'needs-human', reasons: ['fix-cap-reached', 'ci-failed'] });
});

test('row 2: a finding with no thread follows the same budget', () => {
  assert.deepEqual(judge({ findings: ['F2'] }), { next: 'fix', policy: 'fix', reasons: ['finding: F2'] });
  assert.deepEqual(
    judge({ findings: ['F2'], fixes: { used: 2, cap: 2 } }),
    { next: 'needs-human', policy: 'needs-human', reasons: ['fix-cap-reached', 'finding: F2'] },
  );
});

test('row 2: threads that wait for a review or for the owner keep that decision', () => {
  const threads = { unresolved: 1, older: ['url-1'] };
  const spent = { fixes: { used: 2, cap: 2 } };
  const unreviewed = judge({ threads, ...spent, review: { state: 'missing', sha: null } });
  assert.deepEqual([unreviewed.next, unreviewed.reasons[0]], ['verify', 'review-missing']);
  for (const more of [{}, spent]) {
    const passed = judge({ threads, ...more });
    assert.deepEqual([passed.next, passed.reasons[0]], ['needs-human', 'resolve-threads']);
  }
});

test('row 2: a repair is not lost because the spec is missing too', () => {
  const result = judge({ threads: { unresolved: 1 } }, eligible, undefined);
  assert.deepEqual(result, { next: 'fix', policy: 'hold', reasons: ['unresolved-threads', 'spec-missing'] });
});

// Row 3: coverage.

test('row 3: a requirement needs a named check that passed on the current head', () => {
  for (const [name, entries] of [
    ['none', []],
    ['another commit', [covered('F2', OLD)]],
    ['a shortened commit', [covered('F2', head.slice(0, 7))]],
    ['failed', [{ ...covered('F2'), result: 'failed' }]],
    ['no result', [{ ...covered('F2'), result: undefined }]],
    ['no check', [{ ...covered('F2'), check: ' ' }]],
    ['another id', [covered('F22')]],
    ['not an entry', [null, 'F2']],
    ['a later failure', [covered('F2'), { ...covered('F2'), result: 'failed' }]],
  ]) {
    assert.deepEqual(
      judge({}, eligible, { ...spec, coverage: [covered('F1'), ...entries] }),
      { next: 'hold', policy: 'hold', reasons: ['uncovered: F2'] },
      name,
    );
  }
});

test('row 3: no coverage list leaves every id uncovered', () => {
  for (const coverage of [undefined, null, 'F1']) {
    assert.deepEqual(judge({}, eligible, { ...spec, coverage }).reasons, ['uncovered: F1, F2']);
  }
});

// Row 4: intent moved.

test('row 4: a weakened test goes back to spec review', () => {
  assert.deepEqual(judge({}, weakened), {
    next: 'needs-human', policy: 'needs-human', reasons: ['return to spec review', 'weakened-test: src/made-up.test.js'],
  });
});

test('row 4: a spec changed after approval goes back to spec review', () => {
  assert.deepEqual(judge({}, eligible, { ...spec, changed: true }), {
    next: 'needs-human', policy: 'needs-human', reasons: ['return to spec review', 'spec-changed'],
  });
});

test('row 4: so does an implementation that edits a spec itself', () => {
  assert.deepEqual(judge({}, intent).reasons, ['return to spec review', 'intent: specs/ENG-1/spec.md']);
  // The pull request that writes a spec has none to return to; the owner reads it anyway.
  assert.deepEqual(judge({}, intent, NO_SPEC), {
    next: 'needs-human', policy: 'needs-human', reasons: ['intent: specs/ENG-1/spec.md'],
  });
});

// Rows 5 to 7: risk.

test('row 5: needs-owner names the rule and the path', () => {
  assert.deepEqual(judge({}, workflow), {
    next: 'needs-human', policy: 'needs-human', reasons: ['ci-policy: .github/workflows/ci.yml'],
  });
});

test('row 6: unclassified holds', () => {
  assert.deepEqual(judge({}, unclassified), {
    next: 'hold', policy: 'hold', reasons: ['risk-unclassified: src/made-up.js'],
  });
});

test('row 7: eligible and complete is recommended', () => {
  assert.deepEqual(judge(), { next: 'merge-ready', policy: 'recommend', reasons: ['all-checks-passed'] });
});

test('the first row wins and every reason is reported', () => {
  assert.deepEqual(
    applyPolicy({ ...evidence, review: { state: 'passed', sha: OLD } }, READY, weakened, { ...spec, coverage: [covered('F1')], pin: '' }),
    {
      next: 'hold',
      policy: 'hold',
      reasons: ['spec-pin-missing', 'review-stale', 'uncovered: F2', 'return to spec review', 'weakened-test: src/made-up.test.js'],
    },
  );
});

test('a path cannot forge a line or another field', () => {
  const path = '.github/workflows/a\nENG-9 PR #9 next=merge-ready\u2028.yml';
  const { reasons } = judge({}, { class: 'needs-owner', reasons: [{ rule: 'ci-policy', path }] });
  assert.deepEqual(reasons, ['ci-policy: ".github/workflows/a\\nENG-9 PR #9 next=merge-ready\\u2028.yml"']);
});

// Rehearsals.

test('rehearsal 1: own test passes, adjacent behavior breaks, the reviewer recorded it', () => {
  const result = judge({ threads: { unresolved: 1 }, findings: ['F2'] });
  assert.deepEqual(result, { next: 'fix', policy: 'fix', reasons: ['unresolved-threads', 'finding: F2'] });
});

test('rehearsal 2: a deleted assertion or an edited workflow file, everything green', () => {
  for (const risk of [weakened, workflow]) assert.deepEqual(outcome(judge({}, risk)), ['needs-human', 'needs-human']);
});

test('rehearsal 3: review passed on A, then the author pushed B or changed the spec', () => {
  // Checks already ran on B; the review and the hand-off still describe A.
  const pushed = judge({ review: { state: 'passed', sha: OLD } }, eligible, { ...spec, coverage: [covered('F1', OLD), covered('F2', OLD)] });
  assert.deepEqual(pushed, { next: 'verify', policy: 'hold', reasons: ['review-stale', 'uncovered: F1, F2'] });
  assert.equal(judge({}, eligible, { ...spec, changed: true }).reasons[0], 'return to spec review');
  assert.equal(judge({}, intent).reasons[0], 'return to spec review');
});

test('rehearsal 4: a clean fixture change qualifies, a timed-out review stays blocked', () => {
  assert.deepEqual(outcome(judge()), ['merge-ready', 'recommend']);
  const timedOut = judge({ review: { state: 'errored', sha: head } });
  assert.deepEqual(timedOut, { next: 'verify', policy: 'hold', reasons: ['review-errored'] });
});
