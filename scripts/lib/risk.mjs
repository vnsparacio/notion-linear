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
// Whether a slash starts a regular expression or is a division depends on the
// code before it. After these an expression follows: a slash starts a regular
// expression, and a brace opens an object literal rather than a block.
const BEFORE_EXPRESSION = /(?:[(,=:[!&|?+\-*%~^]|\b(?:return|typeof|case|await|yield|of|in))$/;
// After these a statement follows, so a slash starts a regular expression too.
const BEFORE_STATEMENT = /(?:^|[{;]|=>|\b(?:else|do))$/;
// A parenthesis after these holds a condition or loop head, not a value.
const BEFORE_HEAD = /(?:^|[^.\w$])(?:if|while|with|for|for\s+await)$/;
// Enough of the preceding code for the three patterns above.
const TAIL_LENGTH = 16;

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
  // Each unclosed `(`, `{` or `${`, and whether a statement follows its closer.
  const open = [];
  let statementFollows = false; // the same, for the last closer
  let inTemplate = false;
  let code = '';
  // The last code characters up to a non-blank one, kept apart because slicing
  // `code` at every slash is slow on a large hunk.
  let tail = '';
  let gap = '';
  let i = 0;

  const matchAt = (regex) => {
    regex.lastIndex = i;
    return regex.exec(source)?.[0];
  };

  const extendTail = (token) => {
    tail = (tail + gap + token).slice(-TAIL_LENGTH);
    gap = '';
  };
  const startsRegex = () =>
    /[)}]$/.test(tail) ? statementFollows : BEFORE_EXPRESSION.test(tail) || BEFORE_STATEMENT.test(tail);

  while (i < source.length) {
    let token = source[i];
    if (inTemplate) {
      if (token === '\\') token = source.slice(i, i + 2);
      else if (source.startsWith('${', i)) token = '${';
      if (token === '`' || token === '${') inTemplate = false;
      if (token === '${') open.push({ token, statementFollows: false });
      code += blank(token);
    } else {
      const skipped =
        matchAt(COMMENT_OR_STRING) ?? (token === '/' && startsRegex() ? matchAt(REGEX_LITERAL) : undefined);
      if (skipped) {
        // Keep the opening quote, so a slash after a string is a division.
        if (token === '/') gap = ' ';
        else extendTail(token);
        code += (token === '/' ? ' ' : token) + blank(skipped.slice(1));
        token = skipped;
      } else {
        if (token === '`') inTemplate = true;
        else if (token === '(') open.push({ token, statementFollows: BEFORE_HEAD.test(tail) });
        else if (token === '{') open.push({ token, statementFollows: !BEFORE_EXPRESSION.test(tail) });
        else if (token === ')') {
          // Opened before the hunk: most likely a call or a group.
          statementFollows = open.at(-1)?.token === '(' ? open.pop().statementFollows : false;
        } else if (token === '}') {
          while (open.at(-1)?.token === '(') open.pop();
          const opener = open.pop();
          // Opened before the hunk: most likely a block.
          statementFollows = opener?.statementFollows ?? true;
          inTemplate = opener?.token === '${';
        }
        code += token;
        if (/\s/.test(token)) gap = ' ';
        else extendTail(token);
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
