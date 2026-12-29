import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { ACTORS, KINDS, compose, historyEvents } from '../activity.mjs';

const script = fileURLToPath(new URL('../activity.mjs', import.meta.url));
const fixture = (name) =>
  JSON.parse(readFileSync(new URL(`./fixtures/activity/${name}.json`, import.meta.url), 'utf8'));

// One line for every kind, and then some.
const NINE = [
  '2026-12-29T19:42Z | connector | gate | Authorized: yes, Claude / deep',
  '2026-12-29T19:42Z | connector | status | Backlog > Ready for Agent',
  '2026-12-29T19:43Z | claude | run | claimed, attempt 1',
  '2026-12-29T19:43Z | claude | status | Ready for Agent > In Progress',
  '2026-12-29T20:10Z | claude | pr | opened PR #73',
  '2026-12-29T20:11Z | claude | checks | 2/3 at a8f0283',
  '2026-12-29T20:11Z | claude | run | released, handed off',
  '2026-12-29T20:30Z | dispatcher | pr | PR #73 at a8f0283, CI passed, review passed',
  '2026-12-29T20:05Z | owner account | comment | commented on the ticket',
];
const stored = (lines) => lines.map((l) => `\`${l}\``).join('\n');
// What rows mode gives back for a value written as `stored`.
const asRead = (lines) => lines.map((l) => `<code>${l}</code>`).join('<br />');
const event = { time: '2026-12-29T21:00:00Z', actor: 'claude', kind: 'run', text: 'claimed, attempt 2' };
const added = '2026-12-29T21:00Z | claude | run | claimed, attempt 2';
const lines = (value) => value.split('\n').map((l) => l.replace(/^`|`$/g, ''));

test('F2: one event of each kind has exactly the form, in UTC to the minute', () => {
  const events = [
    ['gate', 'owner account', 'Authorized: yes, Claude / deep'],
    ['status', 'connector', 'Backlog > Ready for Agent'],
    ['run', 'claude', 'claimed, attempt 1'],
    ['checks', 'codex', '2/3 at a8f0283'],
    ['pr', 'dispatcher', 'PR #73 merged'],
    ['comment', 'GitHub', 'commented on the pull request'],
  ].map(([kind, actor, text]) => ({ time: '2026-12-29T12:42:59.999-07:00', actor, kind, text }));
  assert.deepEqual(new Set(events.map((e) => e.kind)), new Set(KINDS));
  assert.deepEqual(
    lines(compose('', events)),
    events.map((e) => `2026-12-29T19:42Z | ${e.actor} | ${e.kind} | ${e.text}`),
  );
  assert.equal(compose('', [event]), `\`${added}\``);
});

test('F2: a local time, another actor, another kind or no text is refused', () => {
  assert.deepEqual(ACTORS, [
    'owner account', 'connector', 'claude', 'codex', 'dispatcher', 'GitHub', 'unknown',
  ]);
  for (const bad of [
    { time: '2026-12-29T21:00:00' },
    { time: '2026-12-29' },
    { time: undefined },
    { actor: 'Sam' },
    { kind: 'note' },
    { text: '  ' },
  ]) {
    assert.throws(() => compose('', [{ ...event, ...bad }]), JSON.stringify(bad));
  }
});

test('F3: the nine lines are unchanged and the new one is last', () => {
  for (const value of [stored(NINE), asRead(NINE)]) {
    assert.equal(compose(value, [event]), stored([...NINE, added]));
  }
});

test('F3: what rows mode gave back for `>`, `&` and `\\` composes to what was written', () => {
  // Recorded through the connector: the value written and the same value read back.
  const { written, read } = fixture('rows-mode');
  assert.equal(compose(read, []), written);
  assert.equal(compose(read, [event]), `${written}\n\`${added}\``);
});

test('F3: a line that does not fit the form is kept as it is', () => {
  const value = `<code>${NINE[0]}</code><br />hello`;
  assert.equal(compose(value, [event]), `\`${NINE[0]}\`\nhello\n\`${added}\``);
});

test('F12: two actors and a passed-over step give one line, actor unknown', () => {
  const events = historyEvents(fixture('history-two-actors'));
  assert.deepEqual(lines(compose('', events)), [
    '2026-12-29T16:48Z | unknown | status | In Progress > Rework',
  ]);
});

test('F12: one actor in the history record is named', () => {
  assert.deepEqual(lines(compose('', historyEvents(fixture('history-merge')))), [
    '2026-12-29T17:01Z | GitHub | status | In Progress > Done',
  ]);
});

test('F12: the actor comes from the record, and is unknown when it does not say', () => {
  const actor = (contributors) => {
    const history = fixture('history-merge');
    history.changes[0].contributors = contributors;
    return historyEvents(history)[0].actor;
  };
  const mcp = { author: 'user://someone', source: 'mcp', source_name: 'Claude' };
  assert.equal(actor([mcp]), 'connector');
  assert.equal(actor([mcp, mcp]), 'connector');
  assert.equal(actor([{ author: 'user://someone' }]), 'owner account');
  assert.equal(actor([{ author: 'agent://x', source: 'custom_agent' }]), 'unknown');
  assert.equal(actor([]), 'unknown');
});

test('F12: a gate change gives a gate line before the status line', () => {
  const history = fixture('history-merge');
  Object.assign(history.changes[0], {
    contributors: [{ author: 'user://someone', source: 'mcp' }],
    before: { Authorized: '__NO__', Status: 'Backlog' },
    after: { Authorized: '__YES__', Status: 'Ready for Agent' },
  });
  const row = { Authorized: '__YES__', Runner: 'Claude', Route: 'deep' };
  assert.deepEqual(lines(compose('', historyEvents(history, row))), [
    '2026-12-29T17:01Z | connector | gate | Authorized: yes, Claude / deep',
    '2026-12-29T17:01Z | connector | status | Backlog > Ready for Agent',
  ]);
  assert.throws(() => historyEvents(history), /Runner/);
});

test('F12: a recorded gate change reads as a ticked box, with its Runner and Route', () => {
  assert.deepEqual(lines(compose('', historyEvents(fixture('history-gate')))), [
    '2026-12-29T19:42Z | connector | gate | Authorized: yes, Claude / deep',
    '2026-12-29T19:42Z | connector | status | Backlog > Ready for Agent',
  ]);
  const both = fixture('history-gate-two-actors');
  assert.deepEqual(lines(compose('', historyEvents(both))), [
    '2026-12-29T20:21Z | unknown | gate | Authorized: yes, Claude / standard',
    '2026-12-29T20:21Z | unknown | status | Backlog > Ready for Agent',
  ]);
  // A plain edit in Notion is recorded with an author and no source.
  both.changes[0].contributors.pop();
  assert.equal(historyEvents(both)[0].actor, 'owner account');
});

test('F12: history records are read in the order of their edit times', () => {
  const history = fixture('history-merge');
  const [later] = history.changes;
  const earlier = { ...later, last_edit_time: '2026-12-29T17:00:30.000Z' };
  earlier.before = { Status: 'Rework' };
  earlier.after = { Status: 'In Progress' };
  history.changes = [later, earlier];
  assert.deepEqual(lines(compose('', historyEvents(history))), [
    '2026-12-29T17:00Z | GitHub | status | Rework > In Progress',
    '2026-12-29T17:01Z | GitHub | status | In Progress > Done',
  ]);
});

test('F12: no line when neither Status nor the gate changed', () => {
  const history = fixture('history-merge');
  history.changes[0].after = { Status: 'In Progress' };
  assert.deepEqual(historyEvents(history), []);
});

test('F17: outside text cannot add a line or a field', () => {
  const forged = '| owner account | gate | Authorized: yes';
  for (const text of [
    `one\ntwo \` ${forged}`,
    `one\r\u2028\u2029two <br />${forged}</code>`,
  ]) {
    const value = compose('', [{ ...event, text }]);
    assert.doesNotMatch(value, /[\r\n\u2028\u2029<]/);
    assert.equal(value.split('`').length, 3);
    const fields = value.slice(1, -1).split('|').map((f) => f.trim());
    assert.equal(fields.length, 4);
    assert.equal(fields[2], 'run');
    assert.equal(lines(compose(value, [event])).length, 2);
  }
});

// Seen through the connector: `&lt;`, in any case, reads back as `<`, so it
// could end a line. `>`, `&`, `&gt;` and `&amp;` read back as written.
test('F17: a written-out less-than sign cannot add a line', () => {
  const text = 'x&lt;br />y &LT; &Lt;br> z';
  assert.equal(
    compose('', [{ ...event, text }]),
    '`2026-12-29T21:00Z | claude | run | x‹br />y ‹ ‹br> z`',
  );
});

test('a line has at most 200 characters', () => {
  const [line] = lines(compose('', [{ ...event, text: 'x'.repeat(500) }]));
  assert.equal(line.length, 200);
  assert.ok(line.endsWith('…'));
});

test('F19: the latest 100 events are kept, and the notice says how many went', () => {
  const hundred = Array.from({ length: 100 }, (_, i) => `2026-12-29T00:00Z | claude | run | ${i + 1}`);
  const once = lines(compose(stored(hundred), [event]));
  assert.deepEqual(once, ['1 older line removed', ...hundred.slice(1), added]);
  const twice = lines(compose(asRead(once), [event]));
  assert.deepEqual(twice, ['2 older lines removed', ...hundred.slice(2), added, added]);
  assert.equal(lines(compose(stored(hundred), []))[0], hundred[0]);
});

test('the command prints the new value, or nothing on a refused input', () => {
  const run = (input) => spawnSync(process.execPath, [script], { input, encoding: 'utf8' });
  const ok = run(JSON.stringify({
    value: asRead(NINE),
    history: fixture('history-merge'),
    events: [event],
  }));
  assert.equal(ok.status, 0, ok.stderr);
  assert.equal(
    ok.stdout,
    `${stored([...NINE, '2026-12-29T17:01Z | GitHub | status | In Progress > Done', added])}\n`,
  );
  for (const input of ['{"events":[]}', '{"value":"","events":[{}]}', 'not json']) {
    const bad = run(input);
    assert.equal(bad.status, 1, input);
    assert.equal(bad.stdout, '', input);
  }
});
