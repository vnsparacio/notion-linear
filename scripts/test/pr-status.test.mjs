import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile, execFileSync, spawn } from 'node:child_process';
import { chmodSync, closeSync, mkdtempSync, openSync, readFileSync, rmSync, writeFileSync, writeSync } from 'node:fs';
import { once } from 'node:events';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { text } from 'node:stream/consumers';
import { fileURLToPath } from 'node:url';

const SCRIPT = fileURLToPath(new URL('../pr-status.mjs', import.meta.url));
const WORLD = JSON.parse(readFileSync(new URL('./fixtures/pr-status/world.json', import.meta.url)));
const OPEN = ['102', '103', '104', '105', '106', '107', '108'];

// A stand-in for the gh CLI, first on PATH, answering from STUB_WORLD.
const STUB = `#!/usr/bin/env node
const { base, prs, open, broken, truncated } = JSON.parse(process.env.STUB_WORLD);
const args = process.argv.slice(2);
const print = (value) => process.stdout.write(JSON.stringify(value));
const fail = () => { console.error('made-up gh failure'); process.exit(1); };
const pick = (n) => (prs[n] && !prs[n].unreadable ? { ...base, ...prs[n] } : fail());
const run = (name, workflowName, result) => ({ __typename: 'CheckRun', name, workflowName,
  status: result ? 'COMPLETED' : 'IN_PROGRESS', conclusion: result || '' });
if (broken) fail();
if (args[0] === 'pr' && args[1] === 'list') print(open.map((n) => ({ number: Number(n) })));
else if (args[0] === 'pr') {
  const p = pick(args[2]);
  print({ number: Number(args[2]), state: p.state, isDraft: p.isDraft, headRefName: p.headRefName,
    headRefOid: p.head ?? 'abcdef0123-made-up', title: 'Made-up', mergeable: p.mergeable,
    changedFiles: p.files.length + (truncated ? 1 : 0),
    statusCheckRollup: [run('unit', 'CI', p.ci), ...(p.review ? [run('review', 'Claude', p.review)] : [])] });
} else if (args[1] === 'graphql') {
  const n = args.find((a) => a.startsWith('number=')).slice(7);
  const p = pick(n);
  const nodes = p.threads ?? Array(p.unresolved).fill({ isResolved: false });
  print([{ data: { repository: { pullRequest: { reviewThreads: {
    totalCount: nodes.length, pageInfo: { hasNextPage: false }, nodes } } } } }]);
} else if (args[1].endsWith('/comments')) {
  const p = pick(args[1].split('/').at(-2));
  if (p.comments === 'unreadable') fail();
  print([p.comments ?? []]);
} else print([pick(args[1].split('/').at(-2)).files]);
`;

const dir = mkdtempSync(join(tmpdir(), 'pr-status-'));
writeFileSync(join(dir, 'gh'), STUB);
chmodSync(join(dir, 'gh'), 0o755);
after(() => rmSync(dir, { recursive: true, force: true }));

// `input: null` leaves stdin open and silent.
const run = (args = [], { input = '', world = {} } = {}) =>
  new Promise((resolve) => {
    const env = {
      ...process.env,
      PATH: `${dir}${delimiter}${process.env.PATH}`,
      STUB_WORLD: JSON.stringify({ ...WORLD, open: OPEN, ...world }),
    };
    const child = execFile(process.execPath, [SCRIPT, ...args], { env, timeout: 20_000 }, (error, stdout, stderr) =>
      resolve({ code: error ? error.code : 0, stdout, stderr }));
    if (input !== null) child.stdin.end(input);
  });

const line = (n, rest) => `ENG-${n} PR #${n} head=abcdef0 ${rest}`;

test('one line per open pull request', async () => {
  const { code, stdout, stderr } = await run();
  assert.equal(stderr, '');
  assert.equal(code, 0);
  assert.deepEqual(stdout.trimEnd().split('\n'), [
    line(102, 'ci=passed fixes=0/2 risk=eligible policy=hold next=hold reason=draft'),
    'PR #103 head=unknown ci=unknown fixes=0/2 risk=unknown policy=hold next=needs-human reason=access-missing',
    line(104, 'ci=failed fixes=0/2 risk=needs-owner policy=hold next=fix reason=ci-failed'),
    line(105, 'ci=pending fixes=0/2 risk=unclassified policy=hold next=wait reason=ci-pending'),
    line(106, 'ci=passed fixes=0/2 risk=eligible policy=hold next=verify reason=review-missing'),
    line(107, 'ci=passed fixes=0/2 risk=eligible policy=hold next=hold reason=spec-missing'),
    line(108, 'ci=passed fixes=0/2 risk=eligible policy=hold next=fix reason=unresolved-threads'),
  ]);
});

test('--pr limits the run to one pull request, open or not', async () => {
  const { stdout } = await run(['--pr', '101']);
  assert.equal(stdout, `${line(101, 'ci=passed fixes=0/2 risk=eligible policy=none next=closed reason=merged')}\n`);
});

test('with no open pull requests it prints nothing and exits 0', async () => {
  const none = await run([], { world: { open: [] } });
  assert.deepEqual([none.code, none.stdout, none.stderr], [0, '', '']);
  assert.equal((await run(['--json'], { world: { open: [] } })).stdout.trim(), '[]');
});

test('--json prints the same data', async () => {
  const [row] = JSON.parse((await run(['--json', '--pr', '104'])).stdout);
  assert.equal(row.ticket, 'ENG-104');
  assert.equal(row.pr, 104);
  assert.deepEqual(row.ci.failing, ['unit']);
  assert.deepEqual(row.fixes, { used: 0, cap: 2 });
  assert.equal(row.risk.class, 'needs-owner');
  assert.deepEqual([row.next, row.reason], ['fix', 'ci-failed']);
  assert.equal(row.policy, 'hold');
  assert.deepEqual(row.reasons, ['ci-failed', 'spec-missing', 'review-machinery: scripts/lib/made-up.mjs']);
});

const spent = JSON.stringify({ 'ENG-104': { fixes: { used: 2 } }, 'ENG-108': { fixes: { used: 2, cap: 9 } } });

test('two used repair rounds never yield fix, from stdin or a file', async () => {
  const file = join(dir, 'tracker.json');
  writeFileSync(file, spent);
  for (const [args, input] of [[[], spent], [['--tracker', file], '']]) {
    const { stdout } = await run(args, { input });
    assert.ok(!stdout.includes('next=fix'));
    assert.ok(stdout.includes(line(104, 'ci=failed fixes=2/2 risk=needs-owner policy=hold next=needs-human reason=fix-cap-reached')));
    assert.ok(stdout.includes(line(108, 'ci=passed fixes=2/2 risk=eligible policy=hold next=needs-human reason=fix-cap-reached')));
  }
});

test('an active writer or a transfer holds the pull request', async () => {
  const input = JSON.stringify({ 'ENG-104': { writerActive: true }, 'ENG-107': { transfer: true } });
  const { stdout } = await run([], { input });
  assert.match(stdout, /ENG-104 .* next=hold reason=writer-active/);
  assert.match(stdout, /ENG-107 .* next=hold reason=transfer/);
});

const pinned = {
  pin: '1'.repeat(40),
  requirements: ['F1'],
  coverage: [{ id: 'F1', check: 'made-up test', result: 'passed', commit: 'abcdef0123-made-up' }],
  changed: false,
  owners: { F1: 'worker' },
};
const only107 = async (facts, world) =>
  (await run(['--pr', '107'], { input: JSON.stringify({ 'eng-107': facts }), world })).stdout.trimEnd();

test('a complete change is recommended, with a pinned spec or a stated lack of one', async () => {
  for (const spec of [pinned, { required: false }]) {
    assert.equal(
      await only107({ spec }),
      line(107, 'ci=passed fixes=0/2 risk=eligible policy=recommend next=merge-ready reason=all-checks-passed'),
    );
  }
});

test('the policy facts reach the line', async () => {
  for (const [facts, rest] of [
    [{ spec: { ...pinned, coverage: [] } }, 'policy=hold next=hold reason=uncovered: F1'],
    [{ spec: { ...pinned, pin: 'main', coverage: [] } }, 'policy=hold next=hold reason=spec-pin-missing; uncovered: F1'],
    [{ spec: { ...pinned, changed: true } }, 'policy=needs-human next=needs-human reason=return to spec review; spec-changed'],
    [{ spec: pinned, findings: ['F1'] }, 'policy=fix next=fix reason=finding: F1'],
  ]) {
    assert.equal(await only107(facts), line(107, `ci=passed fixes=0/2 risk=eligible ${rest}`));
  }
});

test('an incomplete file list is never recommended', async () => {
  assert.match(await only107({ spec: pinned }, { truncated: true }), /policy=hold next=hold reason=risk-unknown$/);
});

test('an incomplete file list leaves risk unknown', async () => {
  const { stdout } = await run(['--pr', '107'], { world: { truncated: true } });
  assert.match(stdout, / risk=unknown /);
});

test('the script fails only when it cannot do its own job', async () => {
  for (const [args, options] of [
    [[], { world: { broken: true } }],
    [[], { input: 'not json' }],
    [[], { input: '{"ENG-104":{"fixes":{"used":"2"}}}' }],
    [['--tracker', join(dir, 'absent.json')], {}],
    [['--pr', 'x'], {}],
    [['--nope'], {}],
  ]) {
    const { code, stdout, stderr } = await run(args, options);
    assert.notEqual(code, 0, args.join(' '));
    assert.equal(stdout, '');
    assert.match(stderr, /^pr-status: /);
  }
});

test('a fact that is present but unreadable never counts as zero or false', async () => {
  for (const facts of [
    { fixes: 2 },
    { fixes: '2' },
    { fixes: null },
    { fixes: [2] },
    { fixes: { used: null } },
    { fixes: { used: 2, cap: null } },
    { writerActive: null },
    { transfer: null },
    { findings: 'F1' },
    { findings: [1] },
    { spec: null },
    { spec: 'F1' },
    { spec: { required: 'false' } },
    { spec: { pin: 7 } },
    { spec: { requirements: 'F1' } },
    { spec: { requirements: [null] } },
    { spec: { changed: null } },
    { spec: { coverage: {} } },
    { spec: { coverage: ['F1'] } },
    { spec: { coverage: [{ id: 'F1', commit: null }] } },
  ]) {
    const input = JSON.stringify({ 'ENG-104': facts });
    const { code, stdout, stderr } = await run([], { input });
    assert.notEqual(code, 0, input);
    assert.equal(stdout, '', input);
    assert.match(stderr, /^pr-status: invalid tracker facts for ENG-104/, input);
  }
});

test('a stdin that is never closed does not hang the run, and says so', async () => {
  const { code, stdout, stderr } = await run(['--pr', '107'], { input: null });
  assert.equal(code, 0);
  assert.match(stdout, /policy=hold next=hold reason=spec-missing/);
  assert.match(stderr, /^pr-status: .*without tracker facts/);
});

// execFile hands the child a socket, so a real pipe needs a FIFO. Opened read-write, it never ends.
const runOnOpenFifo = async (name, written) => {
  const fifo = join(dir, name);
  execFileSync('mkfifo', [fifo]);
  const fd = openSync(fifo, 'r+');
  if (written !== '') writeSync(fd, written);
  const env = {
    ...process.env,
    PATH: `${dir}${delimiter}${process.env.PATH}`,
    STUB_WORLD: JSON.stringify({ ...WORLD, open: OPEN }),
  };
  const child = spawn(process.execPath, [SCRIPT, '--pr', '107'], { env, stdio: [fd, 'pipe', 'pipe'], timeout: 10_000 });
  const [stdout, stderr, [code]] = await Promise.all([text(child.stdout), text(child.stderr), once(child, 'close')]);
  closeSync(fd);
  return { code, stdout, stderr };
};

test('a pipe its writer keeps open fails the run instead of hanging or dropping facts', async () => {
  for (const [name, written] of [['silent', ''], ['partial', '{"ENG-107":']]) {
    const { code, stdout, stderr } = await runOnOpenFifo(name, written);
    assert.equal(code, 1, name);
    assert.equal(stdout, '', name);
    assert.match(stderr, /^pr-status: .*--tracker/, name);
  }
});

// From a finding to the end, one line per step. The head is always abcdef0; a thread from
// another commit is one the review left before the fix was pushed.
const walk = async (steps) => {
  const thread = (oid) => ({ isResolved: false, comments: { nodes: [{ url: `url-${oid}`, originalCommit: { oid } }] } });
  const lines = [];
  for (const { ci = 'SUCCESS', review = 'SUCCESS', on = [], used = 0, findings = [] } of steps) {
    const pr = { headRefName: 'eng-107-made-up', ci, review, threads: on.map(thread) };
    const input = JSON.stringify({ 'ENG-107': { fixes: { used }, findings, spec: { required: false } } });
    const { stdout } = await run(['--pr', '107'], { input, world: { prs: { 107: pr } } });
    lines.push(/fixes=\S+/.exec(stdout)[0] + / next=.*/.exec(stdout)[0]);
  }
  return lines;
};
const HERE = 'abcdef0123-made-up';
const BEFORE = 'earlier-made-up';

test('walk: a fix that works goes through a review to the owner, then to merge-ready', async () => {
  assert.deepEqual(await walk([
    { on: [HERE], findings: ['F1'] },
    { on: [BEFORE], findings: ['F1'], used: 1, ci: null, review: null },
    { on: [BEFORE], findings: ['F1'], used: 1, review: null },
    { on: [BEFORE], used: 1 },
    { used: 1 },
  ]), [
    'fixes=0/2 next=fix reason=unresolved-threads',
    'fixes=1/2 next=wait reason=ci-pending',
    'fixes=1/2 next=verify reason=review-missing',
    'fixes=1/2 next=needs-human reason=resolve-threads',
    'fixes=1/2 next=merge-ready reason=all-checks-passed',
  ]);
});

test('walk: a fix that does not work gets a second round, a review of it, and then the owner', async () => {
  assert.deepEqual(await walk([
    { on: [BEFORE], findings: ['F1'], used: 1, review: null },
    { on: [BEFORE, HERE], findings: ['F1'], used: 1 },
    { on: [BEFORE, BEFORE], findings: ['F1'], used: 2, review: null },
    { on: [BEFORE, BEFORE, HERE], findings: ['F1'], used: 2 },
  ]), [
    'fixes=1/2 next=verify reason=review-missing',
    'fixes=1/2 next=fix reason=unresolved-threads',
    'fixes=2/2 next=verify reason=review-missing',
    'fixes=2/2 next=needs-human reason=fix-cap-reached',
  ]);
});

// What /dispatch reads as "owner review": a finished change whose reasons are only paths.
const NO_SPEC = { required: false };
const code = (filename) => ({ filename, status: 'modified', patch: '@@ -1 +1 @@\n-a\n+b' });
const SOURCE = code('src/made-up.js');
const with107 = (pr) => ({ prs: { 107: { headRefName: 'eng-107-made-up', ...pr } } });

test('a finished change with unrated paths is held for them alone, and names each', async () => {
  assert.equal(
    await only107({ spec: NO_SPEC }, with107({ files: [SOURCE, code('docs/made-up.md'), code('src/b.js')] })),
    line(107, 'ci=passed fixes=0/2 risk=unclassified policy=hold next=hold '
      + 'reason=risk-unclassified: src/made-up.js; risk-unclassified: src/b.js'),
  );
});

test('next to an owner path, an unrated path is not named', async () => {
  assert.equal(
    await only107({ spec: NO_SPEC }, with107({ files: [SOURCE, code('config/made-up.json')] })),
    line(107, 'ci=passed fixes=0/2 risk=needs-owner policy=needs-human next=needs-human '
      + 'reason=config-dependencies: config/made-up.json'),
  );
});

test('an unrated path never hides a blocking reason', async () => {
  const weakened = { filename: 'src/a.test.js', status: 'modified', patch: '@@ -1 +0,0 @@\n-assert(a)' };
  for (const [facts, files, rest] of [
    [{}, [SOURCE], 'hold reason=spec-missing; risk-unclassified: src/made-up.js'],
    [{ spec: { ...pinned, coverage: [] } }, [SOURCE], 'hold reason=uncovered: F1; risk-unclassified: src/made-up.js'],
    [{ spec: { ...pinned, changed: true } }, [SOURCE],
      'needs-human reason=return to spec review; spec-changed; risk-unclassified: src/made-up.js'],
    [{ spec: NO_SPEC }, [SOURCE, weakened], 'needs-human reason=return to spec review; weakened-test: src/a.test.js'],
    [{ spec: NO_SPEC, findings: ['F1'] }, [SOURCE], 'fix reason=finding: F1; risk-unclassified: src/made-up.js'],
  ]) {
    assert.equal((await only107(facts, with107({ files }))).split(' next=')[1], rest);
  }
});

test('an unrated path is the reason only once CI and the review passed and no thread is open', async () => {
  for (const [pr, facts, rest] of [
    [{ ci: null }, {}, 'wait reason=ci-pending'],
    [{ ci: 'FAILURE' }, {}, 'fix reason=ci-failed'],
    [{ ci: 'SKIPPED' }, {}, 'verify reason=ci-stale'],
    [{ review: null }, {}, 'verify reason=review-missing'],
    [{ review: 'FAILURE' }, {}, 'verify reason=review-errored'],
    [{ unresolved: 1 }, {}, 'fix reason=unresolved-threads'],
    [{ threads: [{ isResolved: false, comments: { nodes: [{ url: 'u', originalCommit: { oid: 'earlier' } }] } }] }, {},
      'needs-human reason=resolve-threads'],
    [{ mergeable: 'CONFLICTING' }, {}, 'needs-human reason=unclassified'],
    [{ isDraft: true }, {}, 'hold reason=draft'],
    [{}, { writerActive: true }, 'hold reason=writer-active'],
    [{}, { transfer: true }, 'hold reason=transfer'],
  ]) {
    const printed = await only107({ spec: NO_SPEC, ...facts }, with107({ files: [SOURCE], ...pr }));
    assert.equal(printed.split(' next=')[1], rest);
  }
});

test('a path cannot forge a separator, a line or a reason', async () => {
  const hostile = 'src/a; spec-missing\nENG-1 next=merge-ready.js';
  const quoted = '"src/a; spec-missing\\nENG-1 next=merge-ready.js"';
  assert.match(
    await only107({ spec: NO_SPEC }, with107({ files: [code(hostile)] })),
    new RegExp(` next=hold reason=risk-unclassified: ${quoted.replace(/[\\.]/g, '\\$&')}$`),
  );
  // The blocking reason still opens its part, also for a reader who splits inside the quotes.
  const weakened = { filename: 'test/a; risk-unclassified: b.js', status: 'removed' };
  assert.match(
    await only107({ spec: NO_SPEC }, with107({ files: [weakened] })),
    / next=needs-human reason=return to spec review; weakened-test: "test\/a; risk-unclassified: b\.js"$/,
  );
  // --json keeps one entry per reason, so nothing has to be split.
  const input = JSON.stringify({ 'ENG-107': { spec: NO_SPEC } });
  const [row] = JSON.parse((await run(['--json', '--pr', '107'], { input, world: with107({ files: [code(hostile)] }) })).stdout);
  assert.deepEqual(row.reasons, [`risk-unclassified: ${quoted}`]);
});

// A review that found nothing wrong but left something for the owner to decide (NL-47).
const HEAD40 = 'abcdef0'.padEnd(40, '1');
const report = ({ outcome = 'needs-owner', commit = HEAD40, findings = 'None' } = {}) =>
  `## Review: ${outcome}\n\nCommit: ${commit}\n\n### Findings\n\n${findings}\n\n### Owner risks\n\n- R1: a made-up risk\n- R2: another\n`;
const BOT = { user: { login: 'github-actions[bot]', type: 'Bot' }, author_association: 'NONE' };
const waiting = { head: HEAD40, unresolved: 2, comments: [{ ...BOT, body: report() }] };
const next107 = async (pr, facts = {}) =>
  (await only107({ spec: NO_SPEC, ...facts }, with107({ ...waiting, ...pr }))).split(' policy=')[1];

test('a finished change with only owner risks waits for the owner, never for a fix', async () => {
  const waits = 'needs-human next=needs-human reason=owner-decision: R1, R2';
  assert.equal(await next107({}), waits);
  assert.equal(await next107({}, { fixes: { used: 2 } }), waits);
  assert.equal(await next107({ files: [code('AGENTS.md')] }), `${waits}; ci-policy: AGENTS.md`);
  assert.equal(await next107({ files: [SOURCE] }), `${waits}; risk-unclassified: src/made-up.js`);
});

test('an owner decision does not hide what the policy finds', async () => {
  for (const [facts, rest] of [
    [{ spec: undefined }, 'hold next=hold reason=spec-missing; owner-decision: R1, R2'],
    [{ spec: { ...pinned, coverage: [] } }, 'hold next=hold reason=uncovered: F1; owner-decision: R1, R2'],
    [{ spec: { ...pinned, changed: true, coverage: [{ ...pinned.coverage[0], commit: HEAD40 }] } },
      'needs-human next=needs-human reason=owner-decision: R1, R2; return to spec review; spec-changed'],
  ]) assert.equal(await next107({}, facts), rest);
});

test('--json has the text of each owner risk', async () => {
  const input = JSON.stringify({ 'ENG-107': { spec: NO_SPEC } });
  const [row] = JSON.parse((await run(['--json', '--pr', '107'], { input, world: with107(waiting) })).stdout);
  assert.deepEqual(row.ownerRisks, [{ id: 'R1', text: 'a made-up risk' }, { id: 'R2', text: 'another' }]);
  assert.deepEqual(row.reasons, ['owner-decision: R1, R2']);
});

test('without such a report on the head, or before the work is finished, nothing changes', async () => {
  const stranger = { user: { login: 'made-up', type: 'User' }, author_association: 'NONE' };
  const comment = (options) => [{ ...BOT, body: report(options) }];
  for (const [pr, rest, facts] of [
    [{ comments: comment({ findings: '#### F1: a defect' }) }, 'fix reason=unresolved-threads'],
    [{}, 'fix reason=unresolved-threads', { findings: ['F1'] }],
    [{ comments: comment({ commit: '2'.repeat(40) }) }, 'fix reason=unresolved-threads'],
    [{ comments: [] }, 'fix reason=unresolved-threads'],
    [{ comments: 'unreadable' }, 'fix reason=unresolved-threads'],
    [{ comments: [{ ...stranger, body: report() }] }, 'fix reason=unresolved-threads'],
    [{ ci: 'FAILURE' }, 'fix reason=ci-failed'],
    [{ ci: null }, 'fix reason=unresolved-threads'],
    [{ ci: 'SKIPPED' }, 'fix reason=unresolved-threads'],
    [{ mergeable: 'CONFLICTING' }, 'fix reason=unresolved-threads'],
    [{ review: null }, 'verify reason=review-missing'],
    [{ review: 'FAILURE' }, 'verify reason=review-errored'],
    [{ isDraft: true }, 'hold reason=draft'],
    // The owner resolved the threads: the decision is made, and the line is what it always was.
    [{ unresolved: 0 }, 'merge-ready reason=all-checks-passed'],
  ]) {
    assert.equal((await next107(pr, facts)).split(' next=')[1] ?? '', rest, JSON.stringify(pr));
  }
});

// ENG-17 F3, F4, F20: `--pr-status` adds the value the dispatcher stores in `PR status`.

const valueRun = async (args, options) => {
  const { code, stdout, stderr } = await run(['--pr-status', ...args], options);
  assert.equal(stderr, '');
  assert.equal(code, 0);
  return stdout.trimEnd().split('\n');
};

// The value is printed as Markdown inline code: one pair of backticks and none between them.
const stored = (printed) => {
  assert.match(printed, /^`[^`]*`$/);
  return printed.slice(1, -1);
};

const VALUE = /^PR #(\d+) head=(\S+) checked=(\d{4}-\d\d-\d\dT\d\d:\d\dZ) ci=(\S+) review=(\S+) threads=(\d+) fixes=(\d+\/\d+) risk=(\S+) policy=(\S+) next=(\S+) reason=(.*)$/;
const fields = (printed) => {
  const match = VALUE.exec(stored(printed));
  assert.ok(match, printed);
  return match.slice(1);
};

test('--pr-status prints the unchanged line, then every field of the value in order, reason last', async () => {
  const minute = () => `${new Date().toISOString().slice(0, 16)}Z`;
  const before = minute();
  const [today, value, ...rest] = await valueRun(['--pr', '108']);
  const after = minute();
  assert.deepEqual(rest, []);
  assert.equal(today, line(108, 'ci=passed fixes=0/2 risk=eligible policy=hold next=fix reason=unresolved-threads'));
  const [pr, head, checked, ...others] = fields(value);
  assert.deepEqual([pr, head], ['108', 'abcdef0']);
  assert.ok(checked >= before && checked <= after, checked);
  assert.deepEqual(others, ['passed', 'passed', '1', '0/2', 'eligible', 'hold', 'fix', 'unresolved-threads']);
});

test('--pr-status prints a pair of lines per open pull request, an unreadable one included', async () => {
  const printed = await valueRun([]);
  const plain = (await run()).stdout.trimEnd().split('\n');
  assert.deepEqual(printed.filter((_, i) => i % 2 === 0), plain);
  const values = printed.filter((_, i) => i % 2 === 1).map(fields);
  assert.deepEqual(values.map(([pr]) => pr), OPEN);
  assert.equal(values[1][1], 'unknown');
});

const changed = (paths) => ({ prs: { ...WORLD.prs, 107: { ...WORLD.prs[107],
  files: paths.map((filename) => ({ filename, status: 'added' })) } } });
const reasonsOf = async (world) =>
  JSON.parse((await run(['--json', '--pr', '107'], { input: STATED, world })).stdout)[0].reasons;
const STATED = JSON.stringify({ 'ENG-107': { spec: { required: false } } });

test('the value keeps every path as it is, and escapes a backtick so the code formatting holds', async () => {
  const world = changed(['specs/_template/_x_.md', 'AGENTS.md', 'scripts/lib/a*b.js', 'scripts/lib/made`up.js']);
  const [today, value] = await valueRun(['--pr', '107'], { input: STATED, world });
  const reason = fields(value).at(-1);
  for (const path of ['specs/_template/_x_.md', 'AGENTS.md', 'a*b.js']) assert.ok(reason.includes(path), path);
  assert.ok(reason.includes('"scripts/lib/made\\u0060up.js"'), reason);
  // The line keeps the backtick as it prints it today.
  assert.ok(today.includes('"scripts/lib/made`up.js"'), today);
  assert.equal(reason, today.split(' reason=')[1].replaceAll('`', '\\u0060'));
});

test('a long value drops whole reasons from the end and counts them', async () => {
  // A semicolon in the name: the cut goes by reason, not by the text "; ".
  const world = changed(Array.from({ length: 60 }, (_, i) => `scripts/made-up; number ${String(i).padStart(2, '0')}.mjs`));
  const all = await reasonsOf(world);
  assert.equal(all.length, 60);
  const [, value] = await valueRun(['--pr', '107'], { input: STATED, world });
  assert.ok(value.length <= 1500, `${value.length}`);
  const reason = fields(value).at(-1);
  const [, kept, dropped] = /^(.*); \+(\d+) more$/.exec(reason);
  const count = all.length - Number(dropped);
  assert.equal(kept, all.slice(0, count).join('; '));
  // As many as fit: the next one would not have.
  assert.ok(value.length + `; ${all[count]}`.length > 1500);
});

test('a single reason too long to fit is dropped whole', async () => {
  const world = changed([`scripts/${'x'.repeat(1600)}.mjs`]);
  const [, value] = await valueRun(['--pr', '107'], { input: STATED, world });
  assert.equal(fields(value).at(-1), '; +1 more');
});

test('--pr-status and --json cannot be combined', async () => {
  const { code, stdout, stderr } = await run(['--pr-status', '--json']);
  assert.notEqual(code, 0);
  assert.equal(stdout, '');
  assert.match(stderr, /^pr-status: /);
});

test('a reviewer check is covered by the review job\'s report, read by the script', async () => {
  const head = 'c'.repeat(40);
  const body = ['## Review: clean', '', `Commit: ${head}`, '', '### Reviewer checks', '', '- F1: passed'].join('\n');
  const comments = [{ user: { login: 'github-actions[bot]', type: 'Bot' }, author_association: 'NONE', body }];
  const facts = { spec: { ...pinned, coverage: [], owners: { F1: 'reviewer' } } };
  assert.match(await only107(facts, with107({ head, comments })), / next=merge-ready reason=all-checks-passed$/);
  assert.match(await only107(facts, with107({ head })), / next=hold reason=uncovered: F1$/);
});
