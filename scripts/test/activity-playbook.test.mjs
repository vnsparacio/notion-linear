// The `Activity` rules in docs/playbooks/tracker.md that a script can check.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { compose } from '../activity.mjs';

const tracker = readFileSync(new URL('../../docs/playbooks/tracker.md', import.meta.url), 'utf8');
const query = tracker
  .split('### Changes with no line')[1]
  .match(/```sql\n([\s\S]*?)```/)[1]
  .replaceAll('<tickets>', 'tickets')
  .replaceAll('<projects>', 'projects');

// Notion's SQL mode returns `Activity` without its code formatting, one line per
// newline, and an empty property as NULL (seen live on 2026-12-29).
const plain = (value) => value.replaceAll('`', '');
const at = (minute, actor, kind, text) => ({ time: `2026-12-29T21:${minute}:00Z`, actor, kind, text });
const GATE = at('00', 'owner account', 'gate', 'Authorized: yes, Claude / deep');
const REVIEW = at('05', 'dispatcher', 'status', 'In Progress > In Review');
const noticed = (kind, text) => at('30', 'unknown', kind, `noticed: ${text}`);

function missing(events, { status = 'In Review', authorized = '__YES__', runner = 'Claude', route = 'deep', writer = null } = {}) {
  const db = new DatabaseSync(':memory:');
  db.exec('CREATE TABLE projects (url, "Repo"); INSERT INTO projects VALUES (\'p\', \'owner/name\')');
  db.exec('CREATE TABLE tickets (url, "Ticket ID", "Status", "Authorized", "Runner", "Route", "Writer", "Activity", "Project")');
  db.prepare('INSERT INTO tickets VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .run('t', 1, status, authorized, runner, route, writer, plain(compose('', events)) || null, '["p"]');
  return db.prepare(query).all('owner/name').length === 1;
}

test('F7: a ticket closed by a merge has a change with no line, until the line is there', () => {
  const done = at('10', 'GitHub', 'status', 'In Review > Done');
  assert.equal(missing([GATE, REVIEW]), false);
  assert.equal(missing([GATE, REVIEW], { status: 'Done' }), true);
  assert.equal(missing([GATE, REVIEW, done], { status: 'Done' }), false);
});

test('F7: a held ticket and one from before the timeline are left out', () => {
  assert.equal(missing([GATE, REVIEW], { status: 'Done', writer: 'claude / run' }), false);
  assert.equal(missing([], { status: 'Done' }), false);
});

test('F7: an empty Runner and Route agree with a line that says none', () => {
  const unset = { authorized: '__NO__', runner: null, route: null };
  assert.equal(missing([GATE, REVIEW], unset), true);
  const none = at('10', 'owner account', 'gate', 'Authorized: no, none / none');
  assert.equal(missing([GATE, REVIEW, none], unset), false);
});

test('F13: without page history, the noticed line is well formed and closes the gap', () => {
  assert.equal(
    plain(compose('', [noticed('status', 'In Review > Done')])),
    '2026-12-29T21:30Z | unknown | status | noticed: In Review > Done',
  );
  assert.equal(missing([GATE, REVIEW, noticed('status', 'In Review > Done')], { status: 'Done' }), false);
  assert.equal(missing([GATE, REVIEW], { runner: 'Codex' }), true);
  const gate = noticed('gate', 'Authorized: yes, Codex / deep');
  assert.equal(missing([GATE, REVIEW, gate], { runner: 'Codex' }), false);
});
