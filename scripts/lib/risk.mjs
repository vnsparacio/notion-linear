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
// only replaces it if it actually calls one, outside comments and strings.
const DELETED_ASSERTION = /assert|expect|should/i;
const ADDED_ASSERTION = /\b(assert|expect)\w*(\.\w+)*\s*\(|\.should\b/;
// A doc comment may have been opened above the hunk.
const DOC_COMMENT_LINE = /^\s*\*/;

// Comments and quoted strings. An unclosed block comment runs to the end.
const COMMENT_OR_STRING = /\/\/.*|\/\*[^]*?(?:\*\/|$)|'(?:\\[^]|[^'\\\n])*'|"(?:\\[^]|[^"\\\n])*"/y;
const REGEX_LITERAL = /\/(?:\\.|\[(?:\\.|[^\]\\\n])*\]|[^/\\[\n])+\//y;
// Code after which a slash starts a regular expression rather than a division.
const BEFORE_REGEX = /(?:^|[(,=:[!&|?{;+\-*%~^]|=>|\b(?:return|typeof|case|await|yield|of|in))$/;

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

const blank = (text) => text.replace(/[^\n]/g, ' ');

// Blanks comments, strings and regular expressions, keeping line breaks and the
// code inside template placeholders. A hunk does not say whether it starts
// inside a template literal, so it is read as starting in code.
function codeOnly(source) {
  const placeholders = []; // open braces inside each unfinished `${`
  let inTemplate = false;
  let code = '';
  let i = 0;

  const matchAt = (regex) => {
    regex.lastIndex = i;
    return regex.exec(source)?.[0];
  };

  while (i < source.length) {
    let token = source[i];
    if (inTemplate) {
      if (token === '\\') token = source.slice(i, i + 2);
      else if (source.startsWith('${', i)) token = '${';
      if (token === '`' || token === '${') inTemplate = false;
      if (token === '${') placeholders.push(0);
      code += blank(token);
    } else {
      const skipped =
        matchAt(COMMENT_OR_STRING) ??
        (token === '/' && BEFORE_REGEX.test(code.trimEnd()) ? matchAt(REGEX_LITERAL) : undefined);
      if (skipped) {
        // Keep the opening quote, so a slash after a string is a division.
        code += (token === '/' ? ' ' : token) + blank(skipped.slice(1));
        token = skipped;
      } else {
        const depth = placeholders.length - 1;
        if (token === '`') inTemplate = true;
        else if (token === '{' && depth >= 0) placeholders[depth] += 1;
        else if (token === '}' && depth >= 0) {
          if (placeholders[depth] === 0) {
            placeholders.pop();
            inTemplate = true;
          } else placeholders[depth] -= 1;
        }
        code += token;
      }
    }
    i += token.length;
  }
  return code;
}

function hunkDeletesAssertion(lines) {
  const deleted = lines.filter((line) => line.startsWith('-') && DELETED_ASSERTION.test(line.slice(1)));
  // Context lines are kept: a comment or string may open or close on one.
  const after = lines.filter((line) => !line.startsWith('-') && !line.startsWith('\\'));
  const code = codeOnly(after.map((line) => line.slice(1)).join('\n')).split('\n');
  const added = after.filter(
    (line, i) => line.startsWith('+') && ADDED_ASSERTION.test(code[i]) && !DOC_COMMENT_LINE.test(line.slice(1)),
  );
  return deleted.length > added.length;
}

// True if any hunk of a unified diff removes more assertions than it adds.
function deletesAssertion(patch) {
  const hunks = [[]];
  let inHunk = false;
  for (const line of patch.split('\n')) {
    if (line.startsWith('@@') || line.startsWith('diff --git ')) {
      hunks.push([]);
      inHunk = line.startsWith('@@');
      continue;
    }
    if (!inHunk && (line.startsWith('--- ') || line.startsWith('+++ '))) continue;
    hunks.at(-1).push(line);
  }
  return hunks.some(hunkDeletesAssertion);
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
  // Wherever it lives, only a new test file can be eligible.
  if (status !== 'added' && isTestFile(path)) return undefined;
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
