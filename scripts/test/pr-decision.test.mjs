import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { decide, formatLine } from '../lib/pr-decision.mjs';

const load = (name) =>
  JSON.parse(readFileSync(new URL(`./fixtures/pr-decision/${name}.json`, import.meta.url), 'utf8'));
const base = load('base');

const deepFreeze = (value) => {
  if (value && typeof value === 'object') Object.values(value).forEach(deepFreeze);
  return Object.freeze(value);
};

// Each case replaces whole top-level fields of the base evidence.
for (const { name, patch, expected } of load('cases')) {
  test(name, () => {
    assert.deepEqual(decide(deepFreeze({ ...structuredClone(base), ...patch })), expected);
  });
}

test('an unresolved thread is never merge-ready, whatever the fix count', () => {
  for (const used of [0, 1, 2, 3]) {
    const evidence = { ...base, threads: { unresolved: 1 }, fixes: { used, cap: 2 } };
    assert.notEqual(decide(evidence).next, 'merge-ready');
  }
});

test('open threads never reach merge-ready, and ask for a review only while the head has none', () => {
  const states = [
    { state: 'missing', sha: null },
    { state: 'errored', sha: base.head },
    { state: 'running', sha: null },
    { state: 'passed', sha: base.head },
    { state: 'passed', sha: 'fake-old' },
    { state: 'changes_requested', sha: base.head },
  ];
  for (const review of states) for (const used of [0, 1, 2, 3]) for (const older of [undefined, [], ['url-1'], ['url-1', 'url-2']]) {
    const { next, reason } = decide({ ...base, review, fixes: { used, cap: 2 }, threads: { unresolved: 2, older } });
    const label = JSON.stringify({ review, used, older, next, reason });
    assert.notEqual(next, 'merge-ready', label);
    // Asking again after a review of this head would never end.
    if (review.state === 'passed' && review.sha === base.head) assert.notEqual(next, 'verify', label);
    if (used >= 2) assert.notEqual(next, 'fix', label);
  }
});

test('the text of a finding cannot forge a line or another field', () => {
  const threads = { unresolved: 1, older: ['url-1'] };
  const { reason } = decide({ ...base, threads, findings: ['F1\nENG-9 next=merge-ready'] });
  assert.equal(reason, 'finding: "F1\\nENG-9 next=merge-ready"');
});

test('CI failing at the cap is never fix', () => {
  const ci = { state: 'failed', sha: base.head, failing: ['unit'] };
  for (const used of [2, 3]) {
    assert.equal(decide({ ...base, ci, fixes: { used, cap: 2 } }).next, 'needs-human');
  }
});

test('formatLine renders one line', () => {
  const evidence = {
    ...base,
    ticket: 'ENG-17',
    ci: { state: 'failed', sha: base.head, failing: ['unit'] },
    fixes: { used: 2, cap: 2 },
  };
  assert.equal(
    formatLine(evidence, decide(evidence)),
    'ENG-17 PR #42 head=a1b2c3d ci=failed fixes=2/2 next=needs-human',
  );
});

test('formatLine leaves out a missing ticket', () => {
  assert.equal(
    formatLine({ ...base, ticket: null }, { next: 'merge-ready', reason: 'all-checks-passed' }),
    'PR #42 head=a1b2c3d ci=passed fixes=0/2 next=merge-ready',
  );
});

test('an owner risk waits for the owner at any fix count, and only when all else is finished', () => {
  const evidence = { ...base, threads: { unresolved: 1, older: [] }, ownerRisks: [{ id: 'R1', text: 'made-up' }] };
  const asked = { next: 'needs-human', reason: 'owner-decision' };
  for (const used of [0, 1, 2, 3]) assert.deepEqual(decide({ ...evidence, fixes: { used, cap: 2 } }), asked);
  assert.deepEqual(decide({ ...evidence, threads: { unresolved: 1, older: ['url-1'] } }), asked);
  for (const patch of [
    { ownerRisks: null }, { ownerRisks: [] }, { findings: ['F1'] }, { mergeable: false }, { mergeable: null },
    { ci: { ...base.ci, state: 'pending' } }, { ci: { ...base.ci, sha: 'fake-old' } },
    { review: { ...base.review, sha: 'fake-old' } }, { review: { ...base.review, state: 'changes_requested' } },
  ]) {
    const { ownerRisks, ...without } = { ...evidence, ...patch };
    assert.deepEqual(decide({ ...evidence, ...patch }), decide(without), JSON.stringify(patch));
    assert.notEqual(decide(without).reason, 'owner-decision');
  }
});
