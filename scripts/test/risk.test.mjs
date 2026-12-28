import assert from 'node:assert/strict';
import { test } from 'node:test';
import { classify } from '../lib/risk.mjs';

const change = (path, status = 'modified', patch = '@@ -1 +1 @@\n-a\n+b') => ({ path, status, patch });
const hunk = (...lines) => ['@@ -1,3 +1,3 @@', ...lines].join('\n');

function needsOwner(changes, rule, path) {
  const result = classify(changes);
  assert.equal(result.class, 'needs-owner', path);
  assert.ok(
    result.reasons.some((r) => r.rule === rule && r.path === path),
    `expected ${rule} for ${path}, got ${JSON.stringify(result.reasons)}`,
  );
}

const PATH_RULES = {
  'ci-policy': [
    '.github/workflows/ci.yml',
    '.claude/settings.json',
    '.claude/agents/worker.md',
    'AGENTS.md',
    'CLAUDE.md',
    'docs/nested/AGENTS.md',
    'agents.md',
  ],
  workflow: ['docs/playbooks/work-ticket.md', 'docs/workflow.md', '.claude/skills/x/SKILL.md'],
  'review-machinery': ['scripts/pr-status.mjs', 'scripts/lib/risk.mjs'],
  intent: ['specs/product.md'],
  'config-dependencies': [
    'config/notion.example.json',
    'package.json',
    'tools/package.json',
    'package-lock.json',
    'npm-shrinkwrap.json',
    'pnpm-lock.yaml',
    'yarn.lock',
    'bun.lockb',
    'go.sum',
  ],
};

for (const [rule, paths] of Object.entries(PATH_RULES)) {
  for (const path of paths) {
    test(`${rule}: ${path}`, () => needsOwner([change(path)], rule, path));
  }
}

const ELIGIBLE = [
  change('docs/architecture.md'),
  change('docs/old.md', 'removed'),
  change('README.md'),
  change('scripts/test/fixtures/risk/a.json', 'added'),
  change('tests/fixtures/a.json'),
  change('scripts/test/new.test.mjs', 'added', hunk('+assert.ok(x);')),
];

for (const c of ELIGIBLE) {
  test(`eligible: ${c.status} ${c.path}`, () => {
    const result = classify([c]);
    assert.equal(result.class, 'eligible', JSON.stringify(result.reasons));
    assert.equal(result.reasons[0].path, c.path);
  });
}

test('mixed eligible and policy paths need the owner', () => {
  needsOwner([change('docs/architecture.md'), change('AGENTS.md')], 'ci-policy', 'AGENTS.md');
  needsOwner([change('AGENTS.md'), change('src/x.js'), change('README.md')], 'ci-policy', 'AGENTS.md');
});

test('every matched rule and path is listed', () => {
  const result = classify([change('AGENTS.md'), change('specs/a.md'), change('README.md')]);
  assert.deepEqual(result.reasons, [
    { rule: 'ci-policy', path: 'AGENTS.md' },
    { rule: 'intent', path: 'specs/a.md' },
  ]);
});

const TEST_FILE = 'scripts/test/a.test.mjs';

const WEAKENED = {
  'removed test file': change(TEST_FILE, 'removed', null),
  'deleted assertion': change(TEST_FILE, 'modified', hunk(' x();', '-  assert.equal(a, 1);')),
  'deleted expect': change('web/a.spec.ts', 'modified', hunk('-expect(a).toBe(1);')),
  'commented-out assertion': change(TEST_FILE, 'modified', hunk('-assert.ok(a);', '+// assert.ok(a);')),
  'fewer assertions than before': change(TEST_FILE, 'modified', hunk('-assert.ok(a);', '-assert.ok(b);', '+assert.ok(c);')),
  'addition in another hunk does not compensate': change(
    TEST_FILE,
    'modified',
    `${hunk('-assert.ok(a);')}\n${hunk('+assert.ok(b);')}`,
  ),
  'import is not a replacement': change(TEST_FILE, 'modified', hunk('-assert.ok(a);', "+import assert from 'node:assert';")),
  'full git diff with headers': change(TEST_FILE, 'modified', `--- a/x\n+++ b/x\n${hunk('-assert.ok(a);')}`),
  'modified test without a patch': change(TEST_FILE, 'modified', null),
};

for (const [name, c] of Object.entries(WEAKENED)) {
  test(`weakened test: ${name}`, () => needsOwner([c], 'weakened-test', c.path));
}

test('a replaced assertion is not weakened, but a modified test is not eligible', () => {
  const result = classify([change(TEST_FILE, 'modified', hunk('-assert.ok(a);', '+assert.equal(a, 1);'))]);
  assert.equal(result.class, 'unclassified');
});

test('renamed test file moved out of the test runner is weakened', () => {
  const c = { ...change('scripts/test/a.mjs.bak', 'renamed', null), previousPath: TEST_FILE };
  needsOwner([c], 'weakened-test', 'scripts/test/a.mjs.bak');
});

test('renamed test file that stays a test is not eligible', () => {
  const c = { ...change('scripts/test/b.test.mjs', 'renamed', null), previousPath: TEST_FILE };
  assert.equal(classify([c]).class, 'unclassified');
});

test('a rename is checked against the previous path', () => {
  const c = { ...change('docs/old-agents.md', 'renamed', null), previousPath: 'AGENTS.md' };
  needsOwner([c], 'ci-policy', 'AGENTS.md');
});

test('a rename with an unknown origin is never eligible', () => {
  assert.equal(classify([change('docs/a.md', 'renamed', null)]).class, 'unclassified');
  const known = { ...change('docs/b.md', 'renamed', null), previousPath: 'docs/a.md' };
  assert.equal(classify([known]).class, 'eligible');
});

test('unknown path is unclassified', () => {
  const result = classify([change('README.md'), change('src/x.js')]);
  assert.deepEqual(result, { class: 'unclassified', reasons: [{ rule: 'unmatched', path: 'src/x.js' }] });
});

test('unknown status and non-canonical paths are never eligible', () => {
  assert.equal(classify([change('docs/a.md', 'copied')]).class, 'unclassified');
  for (const path of ['docs/../src/x.js', './docs/a.md', '/docs/a.md', 'docs//a.md', 'docs\\a.md', '']) {
    assert.equal(classify([change(path)]).class, 'unclassified', path);
  }
});

test('nothing in the input can lower risk', () => {
  const c = { ...change('AGENTS.md'), class: 'eligible', reasons: [] };
  assert.equal(classify([c]).class, 'needs-owner');
});

test('empty or missing change list is unclassified', () => {
  for (const input of [[], undefined, null]) {
    assert.equal(classify(input).class, 'unclassified');
  }
});

test('does not mutate its input', () => {
  const changes = Object.freeze([Object.freeze(change('README.md'))]);
  assert.equal(classify(changes).class, 'eligible');
});
