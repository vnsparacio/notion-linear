// Risk of a pull request, computed from what it changes. No imports, no I/O.

// A match puts the change in `needs-owner`. Matched ignoring case.
const NEEDS_OWNER = {
  'ci-policy': [
    '.github/workflows/**',
    '**/.claude/settings.json',
    '**/.claude/agents/**',
    '**/AGENTS.md',
    '**/CLAUDE.md',
  ],
  workflow: [
    'docs/playbooks/**',
    'docs/workflow.md',
    '**/.claude/skills/**',
  ],
  'review-machinery': [
    'scripts/pr-status.mjs',
    'scripts/lib/**',
  ],
  intent: [
    'specs/**',
  ],
  'config-dependencies': [
    'config/**',
    '**/package.json',
    '**/package-lock.json',
    '**/npm-shrinkwrap.json',
    '**/pnpm-lock.yaml',
    '**/*.lock',
    '**/bun.lockb',
    '**/go.sum',
  ],
};

// A path matching none of the above is eligible only if it matches one of these.
const ELIGIBLE = {
  docs: { paths: ['docs/**'] },
  readme: { paths: ['README.md'] },
  'test-fixture': { paths: ['**/test/fixtures/**', '**/tests/fixtures/**'] },
  'new-test': { paths: ['**/*.test.{code}', '**/*.spec.{code}'], status: 'added' },
};

// Files the weakened-test rule watches: wider than `new-test` on purpose.
const TEST_FILES = [
  '**/*.test.{code}',
  '**/*.spec.{code}',
  '**/*-test.{code}',
  '**/*_test.{code}',
  '**/test-*.{code}',
  '**/test.{code}',
  '**/test/**/*.{code}',
  '**/tests/**/*.{code}',
];
const CODE_EXTENSIONS = ['js', 'mjs', 'cjs', 'jsx', 'ts', 'mts', 'cts', 'tsx'];

// A deleted line counts if it so much as mentions an assertion; an added line
// only replaces it if it actually calls one and is not a comment.
const DELETED_ASSERTION = /assert|expect|should/i;
const ADDED_ASSERTION = /\b(assert|expect)\w*(\.\w+)*\s*\(|\.should\b/;
const COMMENT_LINE = /^\s*(\/\/|\/\*|\*)/;

const STATUSES = ['added', 'modified', 'removed', 'renamed'];

function toRegExp(glob, flags) {
  const source = glob
    .split(/(\*\*\/|\*\*|\*|\{code\})/)
    .map((part) => {
      if (part === '**/') return '(?:.*/)?';
      if (part === '**') return '.*';
      if (part === '*') return '[^/]*';
      if (part === '{code}') return `(?:${CODE_EXTENSIONS.join('|')})`;
      return part.replace(/[.+?^${}()|[\]\\]/g, '\\$&');
    })
    .join('');
  return new RegExp(`^${source}$`, flags);
}

const matches = (globs, path, flags) => globs.some((glob) => toRegExp(glob, flags).test(path));
const isTestFile = (path) => matches(TEST_FILES, path, 'i');

const isCanonical = (path) =>
  path !== '' && !path.includes('\\') && path.split('/').every((s) => s !== '' && s !== '.' && s !== '..');

// True if any hunk of a unified diff removes more assertions than it adds.
function deletesAssertion(patch) {
  let balance = 0;
  let inHunk = false;
  for (const line of patch.split('\n')) {
    if (line.startsWith('@@') || line.startsWith('diff --git ')) {
      if (balance > 0) return true;
      balance = 0;
      inHunk = line.startsWith('@@');
      continue;
    }
    if (!inHunk && (line.startsWith('--- ') || line.startsWith('+++ '))) continue;
    const text = line.slice(1);
    if (line.startsWith('-') && DELETED_ASSERTION.test(text)) balance += 1;
    if (line.startsWith('+') && ADDED_ASSERTION.test(text) && !COMMENT_LINE.test(text)) balance -= 1;
  }
  return balance > 0;
}

function weakensTest({ path, previousPath, status, patch }) {
  const before = previousPath ?? path;
  if (!isTestFile(before) && !isTestFile(path)) return false;
  if (status === 'removed') return true;
  if (isTestFile(before) && !isTestFile(path)) return true;
  if (typeof patch === 'string') return deletesAssertion(patch);
  // No diff to inspect. A new file or a pure rename removes nothing.
  return status !== 'added' && status !== 'renamed';
}

function ownerReasons(change) {
  const reasons = [];
  for (const path of [change.previousPath, change.path]) {
    if (typeof path !== 'string') continue;
    for (const [rule, globs] of Object.entries(NEEDS_OWNER)) {
      if (matches(globs, path, 'i')) reasons.push({ rule, path });
    }
  }
  if (typeof change.path === 'string' && weakensTest(change)) {
    reasons.push({ rule: 'weakened-test', path: change.path });
  }
  return reasons;
}

function eligibleCategory(path, status) {
  if (typeof path !== 'string' || !isCanonical(path)) return undefined;
  const found = Object.entries(ELIGIBLE).find(
    ([, category]) => (!category.status || category.status === status) && matches(category.paths, path),
  );
  return found?.[0];
}

// Both ends of a rename must be eligible, so an unknown origin never is.
function eligibleReason({ path, previousPath, status }) {
  if (!STATUSES.includes(status)) return undefined;
  if (status === 'renamed' && !eligibleCategory(previousPath, status)) return undefined;
  const rule = eligibleCategory(path, status);
  return rule && { rule, path };
}

/**
 * @param {{path: string, status: string, patch: string|null, previousPath?: string}[]} changes
 *   `previousPath` is the old path of a renamed file.
 * @returns {{class: 'needs-owner'|'eligible'|'unclassified', reasons: {rule: string, path: string|null}[]}}
 */
export function classify(changes) {
  if (!Array.isArray(changes) || changes.length === 0) {
    return { class: 'unclassified', reasons: [{ rule: 'empty-change-list', path: null }] };
  }

  const owner = changes.flatMap(ownerReasons);
  if (owner.length > 0) return { class: 'needs-owner', reasons: owner };

  const eligible = changes.map(eligibleReason);
  const unmatched = changes
    .filter((_, i) => !eligible[i])
    .map(({ path }) => ({ rule: 'unmatched', path }));
  if (unmatched.length > 0) return { class: 'unclassified', reasons: unmatched };

  return { class: 'eligible', reasons: eligible };
}
