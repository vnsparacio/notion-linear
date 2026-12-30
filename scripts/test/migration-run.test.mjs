// The run, against a stand-in for Notion with one project row that has text, and
// a record with one new row (F33). It never talks to Notion. All of it is made up.
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { text } from 'node:stream/consumers';
import { fileURLToPath } from 'node:url';
import { createClient } from '../migration/notion.mjs';
import { checksum, buildRecord } from '../migration/record.mjs';
import { checkProjects, runMigration, takeSnapshot, verifyRows } from '../migration/run.mjs';
import { standIn } from './fixtures/notion-migration/stand-in.mjs';

const SCRIPT = fileURLToPath(new URL('../migrate-linear.mjs', import.meta.url));
const CONFIG_TEXT = readFileSync(new URL('./fixtures/notion-migration/config.json', import.meta.url), 'utf8');
const RULES = JSON.parse(CONFIG_TEXT).migration;
const CONFIG = { tickets: 'tickets-source', projects: 'projects-source' };
const TOKEN = 'ntn_invented_0123456789abcdefghijk';
const PAGE_TEXT = '## Vision\n\nThe owner\'s own text.\n\n## Docs\n\nMore of it.';
const { A, B } = RULES.teams;

const ticket = (identifier, extra = {}) => ({
  identifier, team: identifier.split('-')[0], title: `Made-up ${identifier}`, description: `Text of ${identifier}.`, status: 'Done', statusType: 'completed',
  createdAt: '2026-10-01T08:00:00.000Z', closedAt: '2026-10-02T08:00:00.000Z', updatedAt: '2026-10-03T08:00:00.000Z', ...extra,
});
const RECORD = buildRecord({
  kind: 'run',
  tickets: [ticket('A-1'), ticket('A-2', { blockedBy: ['A-1'], parent: 'A-1' }), ticket('B-1', { status: 'In Progress', statusType: 'started', closedAt: null })],
  linearProjects: [{ name: 'Example importer', team: 'A', status: 'Backlog', description: 'Reads rows.' }, { name: 'Second example', team: 'B', status: 'Backlog' }],
}, '2027-01-05', { ...RULES, teams: { A, B } });

const root = mkdtempSync(join(tmpdir(), 'migration-run-'));
after(() => rmSync(root, { recursive: true, force: true }));
let folders = 0;

const title = (content) => ({ title: [{ text: { content } }] });
async function setUp(t, given = {}) {
  const server = await standIn({ token: TOKEN, searchPages: true, ...given });
  t.after(() => server.close());
  server.add('project-a', {
    parent: { type: 'data_source_id', data_source_id: 'projects-source' }, markdown: PAGE_TEXT,
    properties: { Name: title(A.project), Repo: { select: { name: A.repo } }, Status: { status: { name: 'Active' } }, Lead: { people: [{ id: 'the-owner' }] } },
  });
  const folder = join(root, String(++folders));
  mkdirSync(folder);
  const path = join(folder, 'record.json');
  const book = { rows: {}, projects: {}, replaced: {}, pending: null, saves: 0, save() { this.saves++; } };
  const client = createClient({ token: TOKEN, base: server.base, wait: async () => {} });
  const files = { before: `${path}.before.json`, save: (name, value) => writeFileSync(name, JSON.stringify(value)) };
  const start = (record = RECORD, more = {}) => runMigration(client, CONFIG, record, book, { files, ...more });
  return { server, client, book, start, files, folder, path };
}
const inside = (server, source) => [...server.pages.values()].filter((page) => page.parent.data_source_id === source && !page.in_trash);
const created = (server) => server.writes().filter(({ method, path }) => method === 'POST' && path === '/v1/pages').map(({ body }) => body);

test('F33: the run creates the one new project row with its two values, writes the sections, and passes the check', async (t) => {
  const { server, start, book } = await setUp(t);
  const result = await start();
  assert.deepEqual(result.faults, []);
  const [row] = created(server);
  assert.deepEqual(Object.keys(row.properties).sort(), ['Name', 'Repo']);
  // The database has a page template, and a new row must not get it.
  assert.deepEqual(row.template, { type: 'none' });
  assert.equal(inside(server, 'projects-source').length, 2);
  assert.equal(inside(server, 'tickets-source').length, 3);
  const a = server.pages.get('project-a');
  assert.ok(a.markdown.startsWith(PAGE_TEXT));
  assert.match(a.markdown, /From Linear[\s\S]*### Example importer/);
  assert.equal(a.properties.Status.status.name, 'Active');
  const made = server.pages.get(book.projects.B.page);
  assert.match(made.markdown.trim(), /^<toggle heading="h2">\nFrom Linear/);
  assert.equal(made.properties.Lead.people.length, 0);
  const project = (id) => server.pages.get(book.rows[id]).properties.Project.relation.map((item) => item.id);
  assert.deepEqual([project('A-1'), project('B-1')], [['project-a'], [book.projects.B.page]]);
  assert.equal(server.pages.get(book.rows['A-2']).properties['Blocked by'].relation[0].id, book.rows['A-1']);
  assert.equal(server.pages.get(book.rows['A-1']).properties.Status.status.name, 'Done');
  assert.deepEqual(result.counts.projects, { 'Example app': 2, 'Example project': 1 });
});

test('F33: stopped after the project row and started again, there is no second row, and the first copy is kept', async (t) => {
  let broken = true;
  const { server, start, files } = await setUp(t, { crash: (request, body) => broken && request.method === 'POST' && request.url === '/v1/pages' && !!body.properties['Linear ID'] });
  await assert.rejects(start(), /no answer/);
  assert.equal(inside(server, 'projects-source').length, 2);
  const first = readFileSync(files.before, 'utf8');
  broken = false;
  assert.deepEqual((await start()).faults, []);
  assert.equal(inside(server, 'projects-source').length, 2);
  assert.equal(readFileSync(files.before, 'utf8'), first);
  const writes = server.writes().filter(({ method, path }) => method === 'POST' || path.includes('/markdown')).length;
  assert.deepEqual((await start()).faults, []);
  assert.equal(server.writes().filter(({ method, path }) => method === 'POST' || path.includes('/markdown')).length, writes);
});

test('F33: a missing option or property stops the run before its first write, and none is added', async (t) => {
  for (const [given, name] of [
    [{ repos: [A.repo] }, /Repo.*example\/project/], [{ workstreams: [] }, /Workstream.*importer/], [{ without: 'Linear closed' }, /Linear closed/],
  ]) {
    const { server, start, files } = await setUp(t, given);
    const record = structuredClone(RECORD);
    record.tickets[2].properties.Workstream = 'importer';
    await assert.rejects(start(record), name);
    assert.deepEqual(server.writes(), []);
    assert.ok(!existsSync(files.before));
  }
});

test('F33: a row of that name that the run did not make stops it before it creates one', async (t) => {
  const { server, start } = await setUp(t);
  server.add('the-owners', { parent: { type: 'data_source_id', data_source_id: 'projects-source' }, properties: { Name: title(B.project) } });
  await assert.rejects(start(), /"Example project" is there already/);
  assert.deepEqual(server.writes(), []);
});

test('a project row whose create had no answer is not made twice', async (t) => {
  let lost = false;
  const { server, start } = await setUp(t, { lose: (request, body) => !lost && request.method === 'POST' && request.url === '/v1/pages' && !!body.properties.Name && (lost = true) });
  await assert.rejects(start(), /no answer/);
  await assert.rejects(start(), /"Example project" is there already/);
  assert.equal(inside(server, 'projects-source').length, 2);
});

test('an existing project row that is not the one in the record stops the run', async (t) => {
  const { server, start } = await setUp(t);
  server.pages.get('project-a').properties.Repo.select = { name: B.repo };
  await assert.rejects(start(), /project row of team A.*Repo/);
  assert.deepEqual(server.writes(), []);
});

test('F33: the check of F31 fails on each fault and names it', async (t) => {
  const { server, client, start, files, book } = await setUp(t);
  await start();
  const before = JSON.parse(readFileSync(files.before));
  const good = await takeSnapshot(client, CONFIG);
  const check = (change) => {
    const after = structuredClone(good);
    change(after);
    return checkProjects(before, after, RECORD, book, CONFIG);
  };
  assert.deepEqual(check(() => {}), []);
  const old = (after) => after.projects.find(({ id }) => id === 'project-a');
  const fresh = (after) => after.projects.find(({ id }) => id === book.projects.B.page);
  const faults = {
    'an extra project row': [(s) => s.projects.push({ ...structuredClone(fresh(s)), id: 'extra', name: 'Extra' }), /Extra.*not in the record/],
    'a project row that is gone': [(s) => { s.projects = s.projects.filter(({ id }) => id !== 'project-a'); }, /Example app.*gone/],
    'a value in the new row': [(s) => { fresh(s).properties.Lead.value = ['someone']; }, /Example project.*Lead/],
    'another name on the new row': [(s) => { fresh(s).properties.Name.value = 'Other'; }, /Example project.*Name/],
    'another status on the new row': [(s) => { fresh(s).properties.Status.value = 'Active'; }, /Example project.*Status/],
    'a changed property on the old row': [(s) => { old(s).properties.Status.value = 'Paused'; }, /Example app.*Status/],
    'changed text outside the section': [(s) => { old(s).body = old(s).body.replace('own text', 'text'); }, /Example app.*outside/],
    'changed text in another section': [(s) => { old(s).body = old(s).body.replace('More of it.', 'Less of it.'); }, /Example app.*outside/],
    'changed text inside the section': [(s) => { old(s).body = old(s).body.replace('Reads rows.', 'Reads columns.'); }, /Example app.*From Linear/],
    'text on the new row': [(s) => { fresh(s).body = `Hello.\n\n${fresh(s).body}`; }, /Example project.*outside/],
    'a page somewhere else': [(s) => s.reached.push({ type: 'page', id: 'stray', title: 'A stray page' }), /A stray page/],
    'a child page on a project page': [(s) => old(s).children.push('child'), /Example app.*child page/],
    'a new option': [(s) => s.schemas.tickets.Workstream.options.push('extra-lane'), /Tickets.*Workstream.*extra-lane/],
    'a new property': [(s) => { s.schemas.projects.Extra = { type: 'url' }; }, /Projects.*Extra/],
  };
  for (const [name, [change, named]] of Object.entries(faults)) {
    const found = check(change);
    assert.equal(found.length, 1, `${name}: ${found.join(' / ')}`);
    assert.match(found[0], named, name);
  }
  // A section on a page for which the record has none.
  const record = structuredClone(RECORD);
  record.projects[0].section = null;
  assert.match(checkProjects(before, good, record, book, CONFIG).join(), /Example app.*section the record does not have/);
  assert.ok(server.pages.size > 0);
});

test('a fault fails the run itself, though every ticket is right', async (t) => {
  const { server, start } = await setUp(t);
  const add = server.pages.get('project-a');
  const result = await start(RECORD, { say: (line) => { if (/^B-1/.test(line)) add.properties.Status.status = { name: 'Paused' }; } });
  assert.match(result.faults.join(), /Example app.*Status/);
});

// --- the closing check, on rows as Notion lists them ------------------------

// More rows than one answer holds, and one that waits for more others than a
// page shows.
const BLOCKERS = Array.from({ length: 30 }, (_, index) => `A-${index + 1}`);
const BIG = buildRecord({
  kind: 'run',
  tickets: [
    ...Array.from({ length: 119 }, (_, index) => ticket(`A-${index + 1}`)),
    ticket('A-120', { blockedBy: BLOCKERS, parent: 'A-1' }), ticket('B-1'),
  ],
  linearProjects: [],
}, '2027-01-05', { ...RULES, teams: { A, B } });

test('a good run with more than 100 rows, and more than 25 entries in a relation, passes its closing check', async (t) => {
  const { server, start, book } = await setUp(t);
  const result = await start(BIG);
  assert.deepEqual(result.faults, []);
  assert.deepEqual(result.counts, { status: { Done: 121 }, projects: { 'Example app': 120, 'Example project': 1 } });
  assert.equal(server.pages.get(book.rows['A-120']).properties['Blocked by'].relation.length, 30);
});

test('the closing check names a missing row, a second row, a wrong property and a wrong relation', async (t) => {
  const { server, client, start, book } = await setUp(t);
  await start(BIG);
  const project = { A: 'project-a', B: book.projects.B.page };
  const record = { ...BIG, tickets: BIG.tickets.map((one) => ({ ...one, properties: { ...one.properties, Project: [project[one.team]] } })) };
  const faultsAfter = async (change) => {
    const kept = structuredClone([...server.pages]);
    change((id) => server.pages.get(book.rows[id]));
    const { faults } = await verifyRows(client, CONFIG, record, book);
    server.pages.clear();
    for (const [id, page] of kept) server.pages.set(id, page);
    return faults;
  };
  assert.deepEqual(await faultsAfter(() => {}), []);
  assert.deepEqual(await faultsAfter((row) => { row('A-7').in_trash = true; }), ['A-7: no row(s) with this Linear ID']);
  assert.deepEqual(await faultsAfter(() => server.add('copy', { properties: { 'Linear ID': { rich_text: [{ text: { content: 'A-110' } }] } } })), ['A-110: 2 row(s) with this Linear ID']);
  assert.deepEqual(await faultsAfter((row) => { row('B-1').properties.Status.status = { name: 'Backlog' }; }), ['B-1: the property Status is not as recorded']);
  assert.deepEqual(await faultsAfter((row) => { row('A-3').properties.Authorized.checkbox = true; }), ['A-3: the property Authorized is not as recorded']);
  assert.deepEqual(await faultsAfter((row) => { row('A-120').properties.Parent.relation = [{ id: book.rows['A-2'] }]; }), ['A-120: the property Parent is not as recorded']);
  // The last of 30, past what a query shows.
  assert.deepEqual(await faultsAfter((row) => { row('A-120').properties['Blocked by'].relation[29] = { id: book.rows['B-1'] }; }), ['A-120: the property Blocked by is not as recorded']);
});

test('a changed property of a project row other than Name is reported, from before the run and from after it', async (t) => {
  const { server, client, start, files, book } = await setUp(t);
  const row = server.pages.get('project-a');
  row.properties.Priority.select = { name: 'High' };
  await start();
  const before = JSON.parse(readFileSync(files.before, 'utf8'));
  const after = await takeSnapshot(client, CONFIG);
  for (const snapshot of [before, after]) {
    const { properties } = snapshot.projects.find(({ id }) => id === 'project-a');
    assert.deepEqual([properties.Repo.value, properties.Status.value, properties.Priority.value], [A.repo, 'Active', 'High']);
  }
  row.properties.Priority.select = { name: 'Low' };
  row.properties['Target date'].date = { start: '2027-02-01' };
  const faults = checkProjects(before, await takeSnapshot(client, CONFIG), RECORD, book, CONFIG);
  assert.equal(faults.length, 2, faults.join(' / '));
  assert.match(faults.join(), /Example app: the property Priority is "Low", not "High".*Example app: the property Target date/);
});

test('a page that the GitHub connection added during the run is listed apart, and any other new page is a fault', async (t) => {
  const { server, start } = await setUp(t);
  const page = (id, parent, name) => server.add(id, { parent, properties: { Title: title(name) } });
  const result = await start(RECORD, {
    say: (line) => {
      if (!/^B-1/.test(line)) return;
      page('a-pull-request', { type: 'data_source_id', data_source_id: 'github-source' }, 'Made-up pull request');
      page('a-stray', { type: 'data_source_id', data_source_id: 'another-source' }, 'Made-up stray page');
    },
  });
  assert.deepEqual(result.faults, ['New, and not in the record: page a-stray "Made-up stray page"']);
  assert.deepEqual(result.connection, ['page a-pull-request "Made-up pull request"']);
});

// --- a link that Notion cuts in several ------------------------------------

const LINK = '[Example: share the helpers in `lib/tools.ts` now](https://example.com/pull/7)';
const CUT = '[Example: share the helpers in ](https://example.com/pull/7)[<code>lib/tools.ts</code>](https://example.com/pull/7)[ now](https://example.com/pull/7)';
const withLinks = () => {
  const record = structuredClone(RECORD);
  record.tickets[0].body = record.tickets[0].body.replace('Text of A-1.', `Text of A-1. ${LINK}`);
  record.projects[0].section = record.projects[0].section.replace('Reads rows.', `Reads rows. ${LINK}`);
  return record;
};

test('a link with code in its text, which Notion cuts in several, passes in a body and in a section, and in a second start', async (t) => {
  const { server, start, book } = await setUp(t);
  const record = withLinks();
  assert.deepEqual((await start(record)).faults, []);
  for (const id of [book.rows['A-1'], 'project-a']) assert.ok(server.pages.get(id).markdown.includes(CUT), id);
  const again = await start(record);
  assert.deepEqual([again.faults, again.created, again.found], [[], 0, 3]);
  assert.equal(created(server).length, 4);
});

test('a changed word in such a link stops the run, in a body and in a section', async (t) => {
  const { server, client, start, book, files } = await setUp(t);
  const record = withLinks();
  await start(record);
  const row = server.pages.get(book.rows['A-1']);
  const good = row.markdown;
  for (const [from, to] of [['share', 'move'], ['lib/tools.ts', 'lib/tool.ts'], ['[ now](https://example.com/pull/7)', '[ now](https://example.com/pull/8)'], ['[ now](https://example.com/pull/7)', ' now']]) {
    assert.ok(good.includes(from));
    row.markdown = good.replace(from, to);
    await assert.rejects(start(record), /A-1: .*changed/);
  }
  row.markdown = good;
  const page = server.pages.get('project-a');
  page.markdown = page.markdown.replace('[ now]', '[ later]');
  await assert.rejects(start(record), /project page project-a: text changed/);
  const faults = checkProjects(JSON.parse(readFileSync(files.before, 'utf8')), await takeSnapshot(client, CONFIG), record, book, CONFIG);
  assert.match(faults.join(), /"From Linear" section is not as recorded/);
  assert.equal(created(server).length, 4);
});

test('a run that stopped right after it made such a row goes on from it, and makes no second one', async (t) => {
  // The state the stop leaves behind: the row is made and noted, the rest is not.
  let wrong = true;
  const { server, start, book } = await setUp(t, { damage: { 'A-1': (text) => (wrong ? text.replace('lib/tools.ts', 'lib/other.ts') : text) } });
  const record = withLinks();
  await assert.rejects(start(record), /A-1: code changed/);
  assert.deepEqual(Object.keys(book.rows), ['A-1']);
  const stopped = server.pages.get(book.rows['A-1']);
  wrong = false;
  stopped.markdown = stopped.markdown.replace('lib/other.ts', 'lib/tools.ts');
  assert.ok(stopped.markdown.includes(CUT));
  const result = await start(record);
  assert.deepEqual([result.faults, result.created, result.found], [[], 2, 1]);
  assert.equal(inside(server, 'tickets-source').length, 3);
  assert.equal(book.rows['A-1'], stopped.id);
});

// --- a ticket whose row the owner trashed --------------------------------

test('a named ticket whose row is in the trash is created again, and its new page takes the place of the old one', async (t) => {
  const { server, start, book } = await setUp(t);
  await start();
  const old = book.rows['A-1'];
  server.pages.get(old).in_trash = true;
  await assert.rejects(start(), /A-1: the row is in the trash/);
  assert.equal(created(server).length, 4);
  const result = await start(RECORD, { again: ['A-1'] });
  assert.deepEqual(result.faults, []);
  assert.notEqual(book.rows['A-1'], old);
  assert.equal(created(server).length, 5);
  // The other ticket now points to the new page.
  assert.deepEqual(server.pages.get(book.rows['A-2']).properties['Blocked by'].relation.map(({ id }) => id), [book.rows['A-1']]);

  // The same restart a second time makes no second row.
  const writes = server.writes().length;
  await assert.rejects(start(RECORD, { again: ['A-1'] }), /A-1.*not in the trash/);
  assert.equal(server.writes().length, writes);
  assert.deepEqual((await start()).faults, []);
  assert.equal(created(server).length, 5);
});

test('any other row of the run in the trash still stops it, and so does a name that does not fit, before the first write', async (t) => {
  const { server, start, book } = await setUp(t);
  await start();
  const writes = server.writes().length;
  await assert.rejects(start(RECORD, { again: ['C-9'] }), /C-9.*not in the record/);
  await assert.rejects(start(RECORD, { again: ['A-1'] }), /A-1.*not in the trash/);
  assert.equal(server.writes().length, writes);
  for (const id of ['A-1', 'B-1']) server.pages.get(book.rows[id]).in_trash = true;
  await assert.rejects(start(RECORD, { again: ['A-1'] }), /B-1: the row is in the trash/);
  assert.equal(created(server).length, 5);
});

test('a named ticket whose second create had no answer is not made a third time', async (t) => {
  let lose = false;
  const { server, start, book } = await setUp(t, { lose: (request) => lose && request.method === 'POST' && request.url === '/v1/pages' && !(lose = false) });
  await start();
  server.pages.get(book.rows['A-1']).in_trash = true;
  lose = true;
  await assert.rejects(start(RECORD, { again: ['A-1'] }), /no answer/);
  assert.deepEqual((await start()).faults, []);
  assert.equal(created(server).length, 5);
});

// --- the command -----------------------------------------------------------

async function command(args) {
  const child = spawn(process.execPath, [SCRIPT, ...args], { env: { PATH: process.env.PATH, HOME: process.env.HOME }, stdio: ['ignore', 'pipe', 'pipe'] });
  const [out, err, code] = await Promise.all([text(child.stdout), text(child.stderr), new Promise((done) => { child.on('close', done); })]);
  return { out, err, code, all: out + err };
}

test('F15: the command refuses to start without the owner\'s approval, says how it is given, and makes no request', async (t) => {
  const { server, folder, path } = await setUp(t);
  const put = (name, value) => { writeFileSync(join(folder, name), value, { mode: 0o600 }); return join(folder, name); };
  put('record.json', `${JSON.stringify(RECORD)}\n`);
  const sum = checksum(readFileSync(path, 'utf8'));
  const given = ['run', '--token-file', put('made-up-token', TOKEN), '--config', put('config.json', CONFIG_TEXT), '--stand-in', server.base, '--record', path, '--checksum', sum];
  const refused = await command(given);
  assert.equal(refused.code, 1);
  assert.match(refused.err, /The owner has not approved this record\. .*approve --record/s);
  put('record.json.approval.json', JSON.stringify({ checksum: '0'.repeat(64), approvedAt: '2027-01-05T00:00:00Z' }));
  assert.match((await command(given)).err, /The owner has not approved this record/);
  assert.equal(server.calls.length, 0);

  // An approval does not help a record that the dry run stopped on, or one that other code made.
  for (const [change, why] of [[{ problems: [{ kind: 'tag', where: 'A-1', what: 'x' }] }, /1 item\(s\) have no rule/], [{ code: 'other' }, /made again/]]) {
    const other = put('other.json', JSON.stringify({ ...RECORD, ...change }));
    const otherSum = checksum(readFileSync(other, 'utf8'));
    put('other.json.approval.json', JSON.stringify({ checksum: otherSum, approvedAt: '2027-01-05T00:00:00Z' }));
    assert.match((await command([...given.slice(0, -4), '--record', other, '--checksum', otherSum])).err, why);
  }
  assert.equal(server.calls.length, 0);

  put('record.json.approval.json', JSON.stringify({ checksum: sum, approvedAt: '2027-01-05T00:00:00Z' }));
  const done = await command(given);
  assert.equal(done.code, 0, done.all);
  assert.match(done.out, /3 created, 0 there before/);
  assert.match(done.out, /1 project row\(s\) created, 2 section\(s\) written/);
  assert.match(done.out, /Projects and what the token reaches are as the record says/);
  assert.ok(!done.all.includes(TOKEN));

  // Undo takes the ticket rows. The project part is the owner's (P8).
  const undone = await command(['undo', ...given.slice(1)]);
  assert.equal(undone.code, 0, undone.all);
  assert.match(undone.out, /3 row\(s\) moved to the trash/);
  assert.match(undone.out, /by hand[\s\S]*Example app[\s\S]*Example project/);
  assert.equal(inside(server, 'projects-source').length, 2);
  assert.equal(inside(server, 'tickets-source').length, 0);
});
