import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { delimiter } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { PULL_LIMIT, ticketsFrom, pullsFrom, report } from '../insights.mjs';

const path = (name) => fileURLToPath(new URL(name, import.meta.url));
const json = (name) => JSON.parse(readFileSync(path(`./fixtures/insights/${name}.json`), 'utf8'));
const { results: ROWS } = json('tickets');
const PULLS = json('pulls');
const NOW = new Date('2026-12-30T09:00:00Z');

const text = (rows = ROWS, pulls = PULLS) => report(rows, pulls, NOW);
// The cells of one row of the table, or null if there is no such row.
const cells = (out, label) => {
  const line = out.split('\n').find((each) => each.startsWith(`${label}  `));
  return line ? line.slice(label.length).trim().split(/ {2,}/) : null;
};
const change = (id, fields) => ROWS.map((row) => (row.id === id ? { ...row, ...fields } : row));
const pr = (n) => `https://github.com/example/app/pull/${n}`;
const gate = (time, more = '') => `${time} | owner account | gate | Authorized: yes, Claude / standard${more}`;

test('F1: tickets merged, canceled and open, and merged per week from Monday in UTC', () => {
  const out = text();
  assert.match(out, /^Pipeline, all authorized tickets, read 2026-12-30 09:00 UTC\n/);
  assert.match(out, /^Tickets: 10\. Merged 6, canceled 2, open 1, done without a merge 1\.$/m);
  assert.match(out, /^Merged by week \(from Monday, UTC\): 2026-12-21: 2, 2026-12-28: 4$/m);
});

test('F1: the week is the UTC week, whatever the local time zone', () => {
  const run = cli([path('./fixtures/insights/tickets.json')], { TZ: 'America/Los_Angeles' });
  assert.match(run.stdout, /2026-12-21: 2, 2026-12-28: 4$/m);
});

test('a Duplicate ticket counts with canceled', () => {
  assert.match(text(change(6, { status: 'Duplicate' })), /canceled 3, open 0,/);
});

test('a merged pull request counts as merged while Status still says In Review', () => {
  const without = ROWS.filter((row) => row.id !== 12);
  assert.match(text(without), /Merged 5, canceled 2, open 1,/);
  assert.equal(cells(text(), 'all')[0], '6');
});

test('F2: both times use the merge time GitHub gives, with median, longest and count', () => {
  const [, opened, authorized] = cells(text(), 'all');
  assert.equal(opened, '1.8h, 8.0h (6)');
  assert.equal(authorized, '6.0h, 10.0h (3 of 6)');
  const only = ROWS.filter((row) => row.id === 1);
  assert.deepEqual(cells(text(only), 'all').slice(1, 3), ['1.0h, 1.0h (1)', '3.0h, 3.0h (1 of 1)']);
});

test('F3: the first yes line is used, and nothing stands in for a missing one', () => {
  const only = (activity) => text([{ ...ROWS[0], activity, created: '2026-12-01T00:00:00Z' }]);
  const figure = (activity) => cells(only(activity), 'all')[2];
  const first = gate('2026-12-23T06:00Z');
  const later = gate('2026-12-23T10:00Z');
  const no = '2026-12-23T01:00Z | owner account | gate | Authorized: no, none / none';
  assert.equal(figure(first), '5.0h, 5.0h (1 of 1)');
  assert.equal(figure([no, first, later].join('\n')), '5.0h, 5.0h (1 of 1)');
  for (const activity of [
    null,
    no,
    [gate('2026-12-23T06:00Z', ', noticed'), later].join('\n'),
    ['2 older lines removed', later].join('\n'),
    gate('2026-12-23T12:00Z'), // after the merge: not when it was authorized
  ]) {
    assert.equal(figure(activity), 'none (0 of 1)', activity);
    assert.match(only(activity), /^Not recorded: authorized time on 1 merged ticket\.$/m);
  }
});

test('Activity as rows mode returns it reads the same', () => {
  const activity = `<code>${gate('2026-12-23T06:00Z')}</code><br /><code>2026-12-23T07:00Z | claude | run | claimed</code>`;
  assert.equal(cells(text([{ ...ROWS[0], activity }]), 'all')[2], '5.0h, 5.0h (1 of 1)');
});

test('F4: fix rounds are Attempts minus one, and 0 or empty is not recorded', () => {
  const attempts = [1, 2, 3, 4, 0, null];
  const rows = attempts.map((each, i) => ({ ...ROWS[0], id: i + 1, attempts: each }));
  const out = text(rows);
  assert.equal(cells(out, 'all')[3], '1 / 1 / 1 / 1');
  assert.match(out, /fix rounds on 2 merged tickets/);
});

test('F5: runner and project rows appear only once there is more than one value', () => {
  const one = text();
  assert.equal(cells(one, 'route standard')[0], '4');
  assert.equal(cells(one, 'route deep')[0], '2');
  assert.equal(cells(one, 'type Feature')[0], '3');
  assert.equal(cells(one, 'type Bug')[0], '3');
  assert.doesNotMatch(one, /^(runner|project) /m);

  const two = text(ROWS.map((row) => {
    if (row.id === 1) return { ...row, runner: 'Codex' };
    return row.id === 2 ? { ...row, project: 'B' } : row;
  }));
  assert.deepEqual(cells(two, 'all'), cells(one, 'all'));
  assert.equal(cells(two, 'route standard')[0], '4');
  assert.equal(cells(two, 'runner Claude')[0], '5');
  assert.equal(cells(two, 'runner Codex')[0], '1');
  assert.equal(cells(two, 'project A')[0], '5');
  assert.equal(cells(two, 'project B')[0], '1');
});

test('F6: only authorized tickets count, whether or not they came from Linear', () => {
  const authorized = ROWS.filter((row) => row.authorized === '__YES__');
  assert.equal(text(), text(authorized));
  assert.notEqual(text(), text(authorized.filter((row) => row.id !== 9)));
});

test('F10: a group with no time says none', () => {
  const rows = [...ROWS, { ...ROWS[5], id: 13, type: 'Improvement' }];
  const out = text(rows);
  assert.deepEqual(cells(out, 'type Improvement'), ['0', 'none', 'none', 'none']);
  assert.doesNotMatch(out, /NaN|(?<!\d)0\.0h/);
  assert.match(text([]), /^Merged by week \(from Monday, UTC\): none$/m);
  assert.deepEqual(cells(text([]), 'all'), ['0', 'none', 'none', 'none']);
});

test('F12: a broken Activity line costs the ticket its authorized time only', () => {
  const out = text(change(1, { activity: `${ROWS[0].activity}\nsomething else` }));
  assert.equal(cells(out, 'all')[2], '8.0h, 10.0h (2 of 6)');
  assert.deepEqual([...cells(out, 'all').slice(0, 2), cells(out, 'all')[3]],
    [...cells(text(), 'all').slice(0, 2), cells(text(), 'all')[3]]);
  assert.match(out, /^Not recorded: authorized time on 4 merged tickets\.$/m);
});

test('F12: a pull request of another repository is counted under Not recorded', () => {
  const foreign = 'https://github.com/example/other/pull/1';
  const out = text(change(7, { pr: foreign }));
  assert.match(out, /^Tickets: 10\. Merged 6, canceled 2, open 1, done without a merge 0\.$/m);
  assert.match(out, /pull request on 1 ticket\./);
  assert.deepEqual(cells(out, 'all'), cells(text(), 'all'));
});

test('F12: a Done ticket with no merge is in no time', () => {
  for (const link of [null, pr(7)]) {
    const out = text(change(7, { pr: link }));
    assert.match(out, /done without a merge 1\./);
    assert.deepEqual(cells(out, 'all'), cells(text(), 'all'));
  }
});

function cli(files, env = {}) {
  return spawnSync(process.execPath, [path('../insights.mjs'), ...files], {
    encoding: 'utf8',
    env: {
      PATH: `${path('./fixtures/insights/bin')}${delimiter}${process.env.PATH}`,
      GH_FIXTURE: path('./fixtures/insights/pulls.json'),
      ...env,
    },
  });
}

const page = (ids, hasMore) => ({ results: ROWS.filter((row) => ids.includes(row.id)), has_more: hasMore });
const failed = (run, message) => {
  assert.equal(run.status, 1);
  assert.equal(run.stdout, '');
  assert.equal(run.stderr.split('\n')[0], message);
};

test('the script prints the report', () => {
  const run = cli([path('./fixtures/insights/tickets.json')]);
  assert.equal(run.status, 0, run.stderr);
  assert.match(run.stdout, /Merged 6, canceled 2, open 1,/);
});

test('F8: a ticket list that may be cut short gives no report', () => {
  const incomplete = 'The ticket list is incomplete. No report.';
  assert.equal(ticketsFrom([page([1, 2], true), page([3], false)]).length, 3);
  for (const pages of [
    [],
    [page([1, 2], true)],
    [{ results: ROWS }],
    [page([1], false), page([2], false)],
    [page([3], true), page([1, 2], false)],
    [page([1, 2], true), page([2, 3], false)],
  ]) {
    assert.throws(() => ticketsFrom(pages), { message: incomplete }, JSON.stringify(pages).slice(0, 80));
  }
  failed(cli([]), incomplete);
  failed(cli([path('./fixtures/insights/no-such-file.json')]), incomplete);
  failed(cli([path('./fixtures/insights/more.json')]), incomplete);
});

test('F9: a GitHub read that fails or may be cut short gives no report', () => {
  const unread = 'GitHub could not be read. No report.';
  const tickets = path('./fixtures/insights/tickets.json');
  failed(cli([tickets], { GH_FIXTURE: '' }), unread);
  failed(cli([tickets], { GH_FIXTURE: path('./fixtures/insights/no-such-file.json') }), unread);
  assert.throws(() => pullsFrom(JSON.stringify(Array(PULL_LIMIT).fill(PULLS[0]))), { message: unread });
  assert.throws(() => pullsFrom('{}'), { message: unread });
});
