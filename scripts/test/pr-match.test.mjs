// Which ticket a pull request may move (specs/ENG-65: F8, F10, F12), seen through the status
// script. The fixture has recorded pull requests of this repository: number, state, branch,
// title and fork flag, nothing else. A case that was never recorded changes one of those.
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const SCRIPT = fileURLToPath(new URL('../pr-status.mjs', import.meta.url));
const RECORDED = JSON.parse(readFileSync(new URL('./fixtures/pr-match/recorded.json', import.meta.url)));
const url = (n) => `https://github.com/vnsparacio/notion-linear/pull/${n}`;
const open = (n, changes = {}) => ({ ...RECORDED[n], state: 'OPEN', ...changes });

// A stand-in for gh, first on PATH. Every call that is not a read of a listed field fails.
const STUB = `#!/usr/bin/env node
const { prs, noList } = JSON.parse(process.env.STUB_WORLD);
const args = process.argv.slice(2);
const print = (value) => process.stdout.write(JSON.stringify(value));
const fail = () => { console.error('made-up gh failure'); process.exit(1); };
const view = (n) => ({ number: Number(n), url: 'https://github.com/vnsparacio/notion-linear/pull/' + n,
  isDraft: false, headRefOid: 'abcdef0123-made-up', mergeable: 'MERGEABLE', changedFiles: 0,
  statusCheckRollup: [], ...prs[n] });
if (args[0] === 'pr' && args[1] === 'list') {
  if (noList) fail();
  print(Object.keys(prs).filter((n) => prs[n].state === 'OPEN').map(view));
} else if (args[0] === 'pr' && args[1] === 'view') print(view(args[2]));
else if (args[0] === 'api' && args[1] === 'graphql') print([{ data: { repository: { pullRequest: {
  reviewThreads: { totalCount: 0, pageInfo: { hasNextPage: false }, nodes: [] } } } } }]);
else if (args[0] === 'api') print([[]]);
else fail();
`;

const dir = mkdtempSync(join(tmpdir(), 'pr-match-'));
writeFileSync(join(dir, 'gh'), STUB);
chmodSync(join(dir, 'gh'), 0o755);
after(() => rmSync(dir, { recursive: true, force: true }));

const run = (prs, { args = ['--json'], facts = {}, noList = false } = {}) =>
  new Promise((resolve, reject) => {
    const env = {
      ...process.env,
      PATH: `${dir}${delimiter}${process.env.PATH}`,
      STUB_WORLD: JSON.stringify({ prs, noList }),
    };
    const child = execFile(process.execPath, [SCRIPT, ...args], { env, timeout: 20_000 }, (error, stdout) =>
      (error ? reject(error) : resolve(stdout)));
    child.stdin.end(JSON.stringify(facts));
  });

// What `--json` says each pull request may move.
const moves = async (prs, options) =>
  Object.fromEntries(JSON.parse(await run(prs, options)).map((row) => [row.pr, row.move]));
const may = (ticket) => ({ ticket, refused: null, pulls: [] });
const mayNot = (refused, pulls = []) => ({ ticket: null, refused, pulls });
const one = async (pr, options) => (await moves({ 90: pr }, options))[90];

test('F8: the id in the branch, or at the start of the title, names the ticket', async () => {
  assert.deepEqual(await one(open(88, { title: 'Activity timeline' })), may('ENG-60'));
  assert.deepEqual(await one(open(88, { headRefName: 'activity-script' })), may('ENG-60'));
  assert.deepEqual(await one(open(87)), may('ENG-65'));
});

test('F8: an id later in the title moves only the ticket the branch and title start name', async () => {
  assert.deepEqual(await one(open(61)), may('ENG-24'));
  assert.deepEqual(await one(open(75)), may('ENG-54'));
});

test('F8: an id only later in the title, or different ids in branch and title, moves nothing', async () => {
  const later = open(75, { headRefName: 'header-amendment', title: 'Spec: a ticket header (amends ENG-17)' });
  assert.deepEqual(await one(later), mayNot('no-ticket'));
  assert.deepEqual(await one(open(85, { title: 'ENG-15: Now view' })), mayNot('ids-differ'));
  assert.deepEqual(await one(open(85, { headRefName: 'eng-43-and-eng-15' })), mayNot('ids-differ'));
  assert.deepEqual(await one(open(85, { headRefName: 'patch', title: 'Fix a footer' })), mayNot('no-ticket'));
});

test('a Linear id is never moved', async () => {
  assert.deepEqual(await one(open(85, { headRefName: 'nl-5-footer', title: 'NL-5: Footer' })), mayNot('nl-ticket'));
});

test('F10: a pull request from a fork moves nothing, even as the one in PR', async () => {
  const fork = open(88, { isCrossRepository: true });
  assert.deepEqual(await one(fork), mayNot('fork'));
  assert.deepEqual(await one(fork, { facts: { 'ENG-60': { pr: url(90) } } }), mayNot('fork'));
});

test('F10: nor does one whose origin GitHub does not say', async () => {
  assert.deepEqual(await one(open(88, { isCrossRepository: undefined })), mayNot('origin-unknown'));
});

test('F10: a fork cannot hold back the pull request of this repository', async () => {
  const got = await moves({ 88: open(88), 90: open(88, { isCrossRepository: true }) });
  assert.deepEqual(got[88], may('ENG-60'));
  assert.deepEqual(got[90], mayNot('fork'));
});

const two = { 88: open(88), 90: open(88, { headRefName: 'eng-60-second-try' }) };

test('F12: two open pull requests for one ticket and PR empty move nothing, and both numbers are given', async () => {
  const got = await moves(two);
  assert.deepEqual(got[88], mayNot('several-open', [88, 90]));
  assert.deepEqual(got[90], mayNot('several-open', [88, 90]));
});

test('F12: with --pr the other open pull request is still seen', async () => {
  assert.deepEqual((await moves(two, { args: ['--json', '--pr', '90'] }))[90], mayNot('several-open', [88, 90]));
});

test('the one in PR counts among several, and the other does not', async () => {
  const got = await moves(two, { facts: { 'ENG-60': { pr: url(88) } } });
  assert.deepEqual(got[88], may('ENG-60'));
  assert.deepEqual(got[90], mayNot('several-open', [88, 90]));
});

test('a finished pull request moves a ticket only if it is the one in PR', async () => {
  const only = { args: ['--json', '--pr', '88'] };
  const merged = { 88: RECORDED[88] };
  assert.deepEqual((await moves(merged, only))[88], mayNot('not-open'));
  assert.deepEqual((await moves(merged, { ...only, facts: { 'ENG-60': { pr: url(88) } } }))[88], may('ENG-60'));
});

test('an open list that cannot be read moves nothing, unless PR names this one', async () => {
  const args = ['--json', '--pr', '88'];
  const prs = { 88: open(88) };
  assert.deepEqual((await moves(prs, { args, noList: true }))[88], mayNot('open-list-unreadable'));
  const facts = { 'ENG-60': { pr: url(88) } };
  assert.deepEqual((await moves(prs, { args, noList: true, facts }))[88], may('ENG-60'));
});

test('a PR fact that is not text stops the run', async () => {
  await assert.rejects(run({ 88: open(88) }, { facts: { 'ENG-60': { pr: 88 } } }));
});

test('the status line is printed as before, fork or not', async () => {
  const stdout = await run({ 88: open(88, { isCrossRepository: true }) }, { args: [] });
  assert.match(stdout, /^ENG-60 PR #88 head=abcdef0 /);
  assert.equal(stdout.trimEnd().split('\n').length, 1);
});
