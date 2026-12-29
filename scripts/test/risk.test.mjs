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

// Added lines where the assertion never runs: it is only text.
const NOT_A_REPLACEMENT = {
  'trailing comment': ['+a(); // assert.ok(a);'],
  'trailing block comment': ['+a(); /* assert.ok(a); */'],
  'double-quoted string': ['+log("assert.ok(a)");'],
  'single-quoted string with an escaped quote': ["+log('it\\'s assert.ok(a)');"],
  'template literal': ['+log(`assert.ok(a)`);'],
  'regular expression': ['+a(/assert.ok(a)/);'],
  'comment after a string holding //': ["+a('http://x'); // assert.ok(a);"],
  'comment line': ['+// assert.ok(a);'],
  'block comment over several lines': ['+/*', '+assert.ok(a);', '+*/'],
  'block comment opened on a context line': [' /*', '+assert.ok(a);', ' */'],
  'doc comment opened before the hunk': ['+ * assert.ok(a);'],
  'regular expression after a condition': ['+if (f(x)) /assert.ok(a)/.test(y);'],
  'regular expression after a for await head': ['+for await (const x of y) /assert.ok(a)/.test(x);'],
  'regular expression after else': ['+else /assert.ok(a)/.test(y);'],
  'regular expression after a block': ['+if (x) {', '+}', '+/assert.ok(a)/.test(y);'],
  'regular expression after a class body': ['+class A {}', '+/assert.ok(a)/.test(y);'],
  'regular expression after a block opened before the hunk': [' }', '+/assert.ok(a)/.test(y);'],
  'template literal over several lines': ['+log(`', '+assert.ok(a);', '+`);'],
  'string continued on the next line': ["+log('\\", "+assert.ok(a)');"],
};

for (const [name, lines] of Object.entries(NOT_A_REPLACEMENT)) {
  test(`weakened test: ${name} is not a replacement`, () => {
    needsOwner([change(TEST_FILE, 'modified', hunk('-assert.ok(a);', ...lines))], 'weakened-test', TEST_FILE);
  });
}

// Added lines with an assertion that does run, next to text that looks like a comment or a string.
const REPLACEMENT = {
  'trailing comment': ['+assert.equal(a, 1); // was assert.ok(a)'],
  'leading block comment': ['+/* why */ assert.equal(a, 1);'],
  'string arguments': ['+assert.equal(a, "b", \'message\');'],
  'URL argument': ["+assert.equal(a, 'https://example.com/b');"],
  'after a string holding //': ["+const u = 'http://x'; assert.equal(a, u);"],
  'after a string holding /*': ["+const g = 'docs/**'; assert.equal(a, g);"],
  'after a template literal holding //': ['+const u = `http://${h}`; assert.equal(a, u);'],
  'inside a template placeholder': ['+log(`${assert.equal(a, 1)}`);'],
  'after nested template literals': ['+const u = `${f({ b: `}` })}`; assert.equal(a, u);'],
  'after a regular expression holding quotes': ['+const r = /["\'`]/;', '+assert.match(a, r);'],
  'after a regular expression holding //': ['+const r = /[//]/; assert.match(a, r);'],
  'after a division': ['+const h = w / 2; assert.equal(a, h / 2);'],
  'between divisions after a call': ['+const h = f(w) / 2; assert.equal(a, h / 2);'],
  'between divisions after a group': ['+const h = (w + 1) / 2; assert.equal(a, h / 2);'],
  'between divisions after a method named like a keyword': ['+const h = q.if(w) / 2; assert.equal(a, h / 2);'],
  'between divisions after an object literal': ['+const h = { w } / 2; assert.equal(a, h / 2);'],
  'between divisions after a template placeholder': ['+const h = `${w}` / 2; assert.equal(a, h / 2);'],
  'between divisions after a group opened before the hunk': [' w)', '+/ 2; assert.equal(a, h / 2);'],
  'after an apostrophe in a comment': ["+f(); // don't", '+assert.equal(a, 1);'],
  'after a closed block comment': [' /*', '  * `note', '  */', '+assert.equal(a, 1);'],
  'after a removed line that opens a comment': ['-/*', '+assert.equal(a, 1);'],
  'expect with a string': ['+expect("a").toBe(a);'],
  'should on a string': ["+'a'.should.equal(a);"],
};

for (const [name, lines] of Object.entries(REPLACEMENT)) {
  test(`not weakened: assertion with ${name}`, () => {
    const result = classify([change(TEST_FILE, 'modified', hunk('-assert.ok(a);', ...lines))]);
    assert.deepEqual(result, { class: 'unclassified', reasons: [{ rule: 'unmatched', path: TEST_FILE }] });
  });
}

test('a large hunk full of slashes is classified quickly', () => {
  const lines = Array.from({ length: 20000 }, (_, i) => `+const h${i} = w / 2 / 3 / 4;`);
  const start = performance.now();
  needsOwner([change(TEST_FILE, 'modified', hunk('-assert.ok(a);', ...lines))], 'weakened-test', TEST_FILE);
  assert.ok(performance.now() - start < 5000);
});

test('an open comment in one hunk does not reach the next', () => {
  const patch = `${hunk('+/*')}\n${hunk('-assert.ok(a);', '+assert.equal(a, 1);')}`;
  assert.equal(classify([change(TEST_FILE, 'modified', patch)]).class, 'unclassified');
});

const FIXTURE_TEST = 'scripts/test/fixtures/a.test.mjs';

test('a gutted test under fixtures is weakened', () => {
  const patch = hunk('-assert.equal(f(1),2);', '+f(1); // assert.equal(f(1),2);');
  needsOwner([change(FIXTURE_TEST, 'modified', patch)], 'weakened-test', FIXTURE_TEST);
});

const MODIFIED_FIXTURE_TESTS = {
  'trivial assertion': change(FIXTURE_TEST, 'modified', hunk('-assert.equal(f(1),2);', '+assert.ok(true);')),
  'skipped test': change(FIXTURE_TEST, 'modified', hunk("-test('x', () => {", "+test.skip('x', () => {")),
  'code helper': change('tests/fixtures/helper.js'),
  'renamed test': { ...change('tests/fixtures/b.test.js', 'renamed'), previousPath: 'tests/fixtures/a.test.js' },
};

for (const [name, c] of Object.entries(MODIFIED_FIXTURE_TESTS)) {
  test(`a changed test file under fixtures is not eligible: ${name}`, () => {
    assert.deepEqual(classify([c]), { class: 'unclassified', reasons: [{ rule: 'unmatched', path: c.path }] });
  });
}

test('data fixtures and new test files under fixtures stay eligible', () => {
  const data = 'scripts/test/fixtures/risk/a.json';
  const renamed = { ...change('tests/fixtures/b.json', 'renamed', null), previousPath: 'tests/fixtures/a.json' };
  const assertionText = change(data, 'modified', hunk('-"assert.ok(a)"', '+"a"'));
  for (const c of [change(data), change(data, 'removed', null), renamed, assertionText, change(FIXTURE_TEST, 'added')]) {
    assert.deepEqual(classify([c]), { class: 'eligible', reasons: [{ rule: 'test-fixture', path: c.path }] });
  }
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
