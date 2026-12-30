// The guide for a person who moves their own Linear workspace: its commands are
// the script's, and its example files go through the dry run as they are. No
// request is made to Linear or Notion, and every name here is invented.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { SELECT } from '../migration/source.mjs';

const root = fileURLToPath(new URL('../../', import.meta.url));
const read = (path) => readFileSync(join(root, path), 'utf8');
const guide = read('docs/migrating-from-linear.md');
const script = read('scripts/migrate-linear.mjs');
const config = join(root, 'config/notion.example.json');

const folder = mkdtempSync(join(tmpdir(), 'guide-'));
after(() => rmSync(folder, { recursive: true, force: true }));
const at = (name) => join(folder, name);
const start = (...args) => execFileSync(process.execPath, [join(root, 'scripts/migrate-linear.mjs'), ...args], { encoding: 'utf8', env: { PATH: process.env.PATH } });

// name -> the options it cannot do without, from the script itself
const needs = Function(`return ({${script.match(/const NEEDS = \{([\s\S]*?)\n\};/)[1]}})`)();
const OPTIONAL = {
  build: ['config', 'plan', 'date'], run: ['config', 'again'], reach: ['config'], trial: ['config'], undo: ['config'],
};

test('every command of the guide is one of the script, with its options, and none is left out', () => {
  const lines = guide.replaceAll('\\\n', ' ').split('\n').map((line) => line.trim()).filter((line) => line.startsWith('node scripts/migrate-linear.mjs'));
  const used = new Set();
  for (const line of lines) {
    const [command, ...rest] = line.split(/\s+/).slice(2);
    assert.ok(needs[command], `no such command: ${line}`);
    used.add(command);
    const options = rest.filter((word) => word.startsWith('--')).map((word) => word.slice(2));
    for (const name of needs[command]) assert.ok(options.includes(name), `${command} needs --${name}: ${line}`);
    for (const name of options) assert.ok([...needs[command], ...OPTIONAL[command] ?? []].includes(name), `${command} has no --${name}: ${line}`);
  }
  assert.deepEqual(Object.keys(needs).filter((name) => !used.has(name)), []);
});

// The table of statuses as the guide shows it, saved as the reader would.
const table = guide.match(/```markdown\n(\| Linear status \| Notion Status \|[\s\S]*?)```/)?.[1];

// One ticket as the connector gives it: every field that was asked for.
const issue = (identifier, fields = {}) => ({
  ...Object.fromEntries(Object.keys(SELECT.issues).map((name) => [name, null])),
  identifier, team: { key: identifier.split('-')[0] }, title: `Invented ticket ${identifier}`, description: 'Invented text.',
  status: 'Backlog', statusType: 'backlog', priority: 'No priority', createdAt: '2026-01-05T09:00:00.000Z', updatedAt: '2026-01-06T09:00:00.000Z', ...fields,
});

function pages() {
  const to = at('pages');
  mkdirSync(to);
  const teams = {
    WEB: [
      issue('WEB-1', {
        status: 'Done', statusType: 'completed', completedAt: '2026-01-08T09:00:00.000Z', priority: 'High', estimate: 3,
        labels: [{ name: 'Bug' }, { name: 'area: checkout' }, { name: 'good first issue' }],
        comments: [{ createdAt: '2026-01-07T09:00:00.000Z', author: { name: 'Sam Example' }, body: 'Fixed.' }],
      }),
      issue('WEB-2', {
        status: 'In Review', statusType: 'started', project: { name: 'Example launch' },
        relations: [{ relationType: 'blockedBy', direction: 'inbound', issue: { identifier: 'WEB-1' } }],
      }),
    ],
    OPS: [issue('OPS-1', { status: 'Todo', statusType: 'unstarted' })],
  };
  for (const [key, issues] of Object.entries(teams)) {
    writeFileSync(join(to, `${key}-0.json`), JSON.stringify({ page: { offset: 0, count: issues.length, hasMore: false }, issues }));
  }
  const project = {
    ...Object.fromEntries(Object.keys(SELECT.projects).map((name) => [name, null])),
    name: 'Example launch', teams: [{ key: 'WEB' }], status: { name: 'Started' }, milestones: [], updates: [], links: [],
  };
  writeFileSync(join(to, 'projects.json'), JSON.stringify({ totalCount: 1, page: { offset: 0, count: 1, hasMore: false }, projects: [project] }));
  return to;
}

test('invented pages and the example config go through the dry run', () => {
  assert.ok(table, 'the guide shows a table of statuses');
  writeFileSync(at('statuses.md'), table);
  const from = pages();
  assert.match(start('source', '--pages', from, '--source', at('source.json')), /3 ticket\(s\) and 1 Linear project\(s\)/);
  const built = start('build', '--source', at('source.json'), '--record', at('record.json'), '--config', config, '--plan', at('statuses.md'));
  assert.match(built, /3 ticket\(s\) and 1 project section\(s\), for the run/);
  assert.doesNotMatch(built, /Without a rule/);
  const sum = built.match(/Checksum: ([0-9a-f]{64})/)[1];
  assert.match(start('unchanged', '--pages', from, '--record', at('record.json'), '--checksum', sum), /The same 3 ticket/);
});

test('the trial source, moved to a team of the example config, builds', () => {
  const trial = read('scripts/test/fixtures/notion-migration/trial-source.json').replaceAll('"team": "D"', '"team": "WEB"');
  writeFileSync(at('trial-source.json'), trial);
  writeFileSync(at('trial-statuses.md'), table ?? '');
  const built = start('build', '--source', at('trial-source.json'), '--record', at('trial.json'), '--config', config, '--plan', at('trial-statuses.md'));
  assert.match(built, /3 ticket\(s\) and 0 project section\(s\), for the trial/);
});

test('the command of the guide that shows each team\'s highest ticket number works on a source', () => {
  const code = guide.match(/^\s*node -e '([^']+)'$/m)?.[1];
  assert.ok(code, 'the guide shows such a command');
  mkdirSync(at('.scratch'));
  const tickets = ['WEB-2', 'WEB-14', 'OPS-3'].map((identifier) => ({ identifier }));
  writeFileSync(at('.scratch/source.json'), JSON.stringify({ tickets }));
  const out = execFileSync(process.execPath, ['-e', code], { cwd: folder, encoding: 'utf8' });
  assert.match(out, /WEB: \{ tickets: 2, highest: 14 \}/);
  assert.match(out, /OPS: \{ tickets: 1, highest: 3 \}/);
});
