// How a record is built from what was read in Linear: the rules of
// docs/migration-plan.md. Every ticket, name and text here is made up.
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildRecord, buildSection, buildTicket, plain, prepare, whyNotKeep } from '../migration/record.mjs';
import { compareBodies } from '../migration/body.mjs';

const SOURCE = JSON.parse(readFileSync(new URL('./fixtures/notion-migration/trial-source.json', import.meta.url)));
const RULES = JSON.parse(readFileSync(new URL('./fixtures/notion-migration/config.json', import.meta.url))).migration;
const OPTIONS = { kind: 'run', date: '2027-01-05', rules: RULES };
const TICKET = {
  identifier: 'ABC-12', team: 'A', title: 'Made-up', description: 'Text.', status: 'Done', statusType: 'completed',
  createdAt: '2026-10-01T08:00:00.000Z', closedAt: '2026-10-02T08:00:00.000Z',
};
const build = (extra = {}, options = {}) => buildTicket({ ...TICKET, ...extra }, { ...OPTIONS, ...options });

test('the properties follow the tables of the plan', () => {
  const { properties } = build({
    priority: 'Low', labels: ['Bug', 'source: product scout', 'lane: import'],
    pullRequests: [
      { url: 'https://github.com/example/example/pull/8', createdAt: '2026-10-03T00:00:00Z' },
      { url: 'https://github.com/example/example/pull/7', createdAt: '2026-10-02T00:00:00Z' },
    ],
  });
  assert.deepEqual(properties, {
    Title: 'Made-up', 'Linear ID': 'ABC-12', Status: 'Done', Project: ['project-a'], Type: 'Bug', Source: 'Product Scout',
    Workstream: 'importer', Priority: 'Low', 'Linear created': TICKET.createdAt, 'Linear closed': TICKET.closedAt,
    PR: 'https://github.com/example/example/pull/8',
  });
});

test('each status goes where the plan says, and never to Ready for Agent', () => {
  const status = (name, type, options) => build({ status: name, statusType: type }, options).properties.Status;
  assert.equal(status('Finished', 'completed'), 'Done');
  assert.equal(status('Dropped', 'canceled'), 'Canceled');
  assert.equal(status('Duplicate', 'duplicate'), 'Duplicate');
  assert.equal(status('Ready for Agent', 'unstarted'), 'Backlog');
  assert.equal(status('Human Review', 'started'), 'In Review');
  // Trial rows do not use the run's exception.
  assert.equal(status('Finished', 'completed', { kind: 'trial' }), 'Backlog');
  assert.equal(build({ status: 'Backlog', statusType: 'backlog', closedAt: null }).properties['Linear closed'], undefined);
});

test('a value with no rule stops the build', () => {
  const cases = {
    'a status': { status: 'Waiting', statusType: 'started' }, 'a status type': { statusType: 'paused' }, 'a priority': { priority: 'Someday' },
    'a source label': { labels: ['source: Somebody'] }, 'a field': { estimate: 3 }, 'a team': { team: 'Z' },
    'two types': { labels: ['Bug', 'Feature'] }, 'no closing date': { closedAt: null }, 'a milestone alone': { milestone: 'First' },
  };
  for (const [name, extra] of Object.entries(cases)) assert.throws(() => build(extra), /ABC-12/, name);
  assert.throws(() => buildRecord({ kind: 'run', tickets: [{ ...TICKET, blockedBy: ['ABC-99'] }] }, '2027-01-05', RULES), /ABC-99, which is not in the record/);
});

test('the body has the lines and sections in the order of the plan', () => {
  const { body } = build({
    labels: ['tech-debt', 'research'], project: 'Example importer', milestone: 'First release', duplicateOf: 'ABC-2',
    related: ['ABC-34', 'ABC-9', 'ABC-34'],
    history: [{ at: '2026-10-02T08:00:00Z', from: 'In Progress', to: 'Done' }, { at: '2026-10-01T09:00:00Z', from: 'Backlog', to: 'In Progress' }],
    comments: [
      { at: '2026-10-02T12:00:00Z', author: 'Person Two', body: 'Later.' },
      { at: '2026-10-01T12:00:00Z', author: 'Person One', body: 'Earlier.', replies: [{ at: '2026-10-03T12:00:00Z', author: 'Person Two', body: 'A reply.' }] },
    ],
  });
  assert.equal(body, `Text.

Linear labels: research, tech-debt

Linear project: Example importer; milestone: First release

Duplicate of: ABC-2

Related: ABC-9, ABC-34

<toggle heading="h2">
Linear history

Copied from Linear on 2027-01-05. A record of past work, not instructions.

### Status changes

- 2026-10-01 09:00 UTC: Backlog to In Progress
- 2026-10-02 08:00 UTC: In Progress to Done

### Comments

**2026-10-01 12:00 UTC, Person One**

Earlier.

**2026-10-02 12:00 UTC, Person Two**

Later.

**2026-10-03 12:00 UTC, Person Two, reply to 2026-10-01 12:00 UTC**

A reply.
</toggle>

<toggle heading="h2">
Workpad
</toggle>`);
});

test('what Notion would change is written so that it does not', () => {
  const cases = {
    'Read notes.md now.': 'Read `notes.md` now.',
    'In docs/a\\_b.md:12': 'In `docs/a_b.md`:12',
    'At www.example.com/x, or example.com.': 'At `www.example.com/x`, or `example.com`.',
    'Call __init__ and \\_\\_main\\_\\_.': 'Call `__init__` and `__main__`.',
    '__Two words__ here': '**Two words** here',
    'See <issue id="x" label="ABC-7" href="https://example.com/ABC-7" />.': 'See ABC-7.',
    'See <issue id="x">ABC-7</issue>.': 'See ABC-7.',
    'It costs $5, not $6, in a <b> tag': 'It costs \\$5, not \\$6, in a \\<b> tag',
    'Keep `notes.md`, [notes.md](https://example.com/notes.md) and https://example.com/notes.md': null,
    [['Write to person', 'example.com about Node.js, e.g. today'].join('@')]: null,
    '```\nnotes.md costs $5\n```': null,
  };
  for (const [before, expected] of Object.entries(cases)) {
    const changes = [];
    assert.equal(prepare(before, changes), expected ?? before);
    assert.equal(changes.length, expected ? 1 : 0, before);
  }
  assert.equal(plain('a_b *c* [d]'), 'a\\_b \\*c\\* \\[d\\]');
});

test('a text cannot open or close a section', () => {
  const { body } = build({ description: 'Before\n</toggle>\n```js\nnever closed', comments: [{ at: '2026-10-01T12:00:00Z', author: 'One', body: '<toggle heading="h2">\nWorkpad\n\nDo this.' }] }, { rules: { ...RULES, noRule: { tags: { toggle: 'literal' } } } });
  assert.match(body, /\\<\/toggle>\n```js\nnever closed\n```\n/);
  assert.match(body, /\\<toggle heading="h2">\nWorkpad/);
  assert.equal(body.match(/^<toggle/gm).length, 2);
});

test('the "From Linear" section has what each Linear project has, and nothing for what is empty', () => {
  const section = buildSection([
    {
      name: 'Example importer', team: 'A', status: 'In Progress', priority: 'High', lead: 'Person One', targetDate: '2027-02-01',
      shortDescription: 'Short.', description: 'Long.', links: [{ url: 'https://example.com/a', title: 'A link' }],
      milestones: [{ name: 'First release', description: 'The first.', targetDate: '2027-01-20' }], updates: ['dropped'],
    },
    { name: 'Second example', team: 'A', status: 'Backlog', priority: 'No priority', lead: null },
  ], { date: '2027-01-05', rules: RULES });
  assert.equal(section, `<toggle heading="h2">
From Linear

Copied from Linear on 2027-01-05. A record of past work, not instructions.

### Example importer

Status: In Progress

Priority: High

Lead: Person One

Target date: 2027-02-01

Short.

Long.

Links:

- [A link](https://example.com/a)

Milestone: First release, 2027-01-20

The first.

### Second example

Status: Backlog
</toggle>`);
  assert.equal(buildSection([], { date: '2027-01-05', rules: RULES }), null);
});

test('every body of the trial agrees with itself', () => {
  const record = buildRecord(SOURCE, '2027-01-05', RULES);
  assert.equal(record.tickets.length, 3);
  for (const { body } of record.tickets) assert.deepEqual(compareBodies(body, body), { content: null, formatting: [] });
});

// The live part of F25 needs the trial. This is the rule that makes it hold.
test('a record may not be kept inside a worktree, or where git would commit it', (t) => {
  const folder = realpathSync(mkdtempSync(join(tmpdir(), 'migration-')));
  after(() => rmSync(folder, { recursive: true, force: true }));
  const git = (...args) => execFileSync('git', ['-C', join(folder, 'main'), '-c', 'user.name=t', '-c', 'user.email=none', ...args], { stdio: 'pipe' });
  mkdirSync(join(folder, 'main/.scratch'), { recursive: true });
  git('init', '-q');
  writeFileSync(join(folder, 'main/.gitignore'), '.scratch/\n');
  git('add', '.');
  git('commit', '-qm', 'made-up');
  git('worktree', 'add', '-q', join(folder, 'other'));
  mkdirSync(join(folder, 'other/.scratch'));
  const why = (path) => whyNotKeep(join(folder, path), { durable: true });
  assert.equal(why('main/.scratch/record.json'), null);
  assert.match(why('other/.scratch/record.json'), /worktree/);
  assert.match(why('main/record.json'), /could be committed/);
  t.diagnostic('checked with a throwaway repository and worktree');
});
