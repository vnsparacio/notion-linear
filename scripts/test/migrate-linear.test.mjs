// The migration against a stand-in for Notion: F21, F22, F24, F27, F28, F29 and
// F30 of specs/ENG-57/checks.md, as far as a test can show them. The token is
// invented, and every ticket, page and session record is made up.
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { text } from 'node:stream/consumers';
import { fileURLToPath } from 'node:url';
import { createClient, createRows, reach, removeSection, writeSection } from '../migration/notion.mjs';
import { buildRecord, buildSection } from '../migration/record.mjs';
import { render, standIn } from './fixtures/notion-migration/stand-in.mjs';

const SCRIPT = fileURLToPath(new URL('../migrate-linear.mjs', import.meta.url));
const SOURCE = fileURLToPath(new URL('./fixtures/notion-migration/trial-source.json', import.meta.url));
const TOKEN = 'ntn_invented_0123456789abcdefghijk';
const CONFIG = { tickets: 'tickets-source', projects: 'projects-source' };
const CONFIG_FILE = fileURLToPath(new URL('./fixtures/notion-migration/config.json', import.meta.url));
const RULES = JSON.parse(readFileSync(CONFIG_FILE)).migration;
const RECORD = buildRecord(JSON.parse(readFileSync(SOURCE)), '2027-01-05', RULES);

const root = mkdtempSync(join(tmpdir(), 'migrate-linear-'));
after(() => rmSync(root, { recursive: true, force: true }));
let folders = 0;

function workspace() {
  const folder = join(root, String(++folders));
  mkdirSync(folder);
  const file = (name, content) => {
    writeFileSync(join(folder, name), content, { mode: 0o600 });
    return join(folder, name);
  };
  return {
    folder, file, token: file('made-up-token', `${TOKEN}\n`), record: join(folder, 'record.json'),
    config: file('config.json', readFileSync(CONFIG_FILE)),
  };
}

async function notion(t, given = {}) {
  const server = await standIn({ token: TOKEN, ...given });
  t.after(() => server.close());
  return server;
}

const clientFor = (server) => createClient({ token: TOKEN, base: server.base, wait: async () => {} });
const journal = () => ({ rows: {}, pending: null, save() {} });

// The environment of the person running the tests may hold a real token.
const ENV = { PATH: process.env.PATH, HOME: process.env.HOME };
async function run(args, { env = {}, input } = {}) {
  const child = spawn(process.execPath, [SCRIPT, ...args], { env: { ...ENV, ...env }, stdio: ['pipe', 'pipe', 'pipe'] });
  child.stdin.on('error', () => {});
  child.stdin.end(input ?? '');
  const [out, err, code] = await Promise.all([text(child.stdout), text(child.stderr), new Promise((done) => { child.on('close', done); })]);
  return { code, out, err, all: out + err };
}

async function builtRecord(space) {
  const { code, out, all } = await run(['build', '--source', SOURCE, '--record', space.record, '--config', space.config, '--date', '2027-01-05']);
  assert.equal(code, 0, all);
  return out.match(/Checksum: ([0-9a-f]{64})/)[1];
}

const steps = (server, from = 0) => server.calls.slice(from).map(({ method, path }) => {
  if (/\/query(\?|$)/.test(path)) return 'look';
  if (method === 'POST' && path === '/v1/pages') return 'create';
  if (method === 'PATCH') return 'change';
  return path.includes('/markdown') ? 'read body' : path.startsWith('/v1/pages/') ? 'read row' : 'other';
});

test('F24: each row is created, read back and compared before the next', async (t) => {
  const server = await notion(t);
  const { created, formatting } = await createRows(clientFor(server), CONFIG, RECORD, journal());
  assert.equal(created, 3);
  assert.deepEqual(formatting, []);
  const one = ['look', 'create', 'read row', 'read body'];
  assert.deepEqual(steps(server), ['other', ...one, ...one, ...one]);
});

test('F24: a damaged second row stops the run, and the third is never created', async (t) => {
  const server = await notion(t, { damage: { 'TRIAL-2': (body) => body.replace('short ', '') } });
  await assert.rejects(createRows(clientFor(server), CONFIG, RECORD, journal()), (error) => {
    assert.match(error.message, /^TRIAL-2: .*line 1/);
    assert.match(error.message, /2 row\(s\) created now, 0 found from before, 1 not reached/);
    return true;
  });
  assert.deepEqual(server.writes().map(({ body }) => body.properties['Linear ID'].rich_text[0].text.content), ['TRIAL-1', 'TRIAL-2']);
  assert.deepEqual(steps(server).slice(-4), ['look', 'create', 'read row', 'read body']);
});

test('F11: a formatting difference is listed with the ticket and place, and the run goes on', async (t) => {
  const server = await notion(t, { damage: { 'TRIAL-1': (body) => body.replace('> The first', 'The first') } });
  const { created, formatting } = await createRows(clientFor(server), CONFIG, RECORD, journal());
  assert.equal(created, 3);
  assert.ok(formatting.some(({ linearId, line, change }) => linearId === 'TRIAL-1' && line > 1 && /quote became paragraph/.test(change)), JSON.stringify(formatting));
});

test('a property that reads back different stops the run', async (t) => {
  const server = await notion(t);
  await createRows(clientFor(server), CONFIG, RECORD, journal());
  const [row] = server.pages.values();
  for (const [name, value] of [['Authorized', { checkbox: true }], ['Runner', { select: { name: 'Claude' } }], ['Priority', { select: null }]]) {
    const before = { ...row.properties[name] };
    Object.assign(row.properties[name], value);
    await assert.rejects(createRows(clientFor(server), CONFIG, RECORD, journal()), new RegExp(`TRIAL-1: the property ${name} differs`));
    row.properties[name] = before;
  }
});

test('the run cannot write a gate property or Ready for Agent', async (t) => {
  const server = await notion(t);
  for (const extra of [{ Authorized: true }, { Runner: 'Claude' }, { Route: 'deep' }, { Assignee: 'someone' }, { Status: 'Ready for Agent' }]) {
    const record = structuredClone(RECORD);
    Object.assign(record.tickets[2].properties, extra);
    await assert.rejects(createRows(clientFor(server), CONFIG, record, journal()), /never/);
  }
  assert.deepEqual(server.writes(), []);
});

// The live half of F14 is in the trial.
test('a restart creates no second row, also when the answer to a create was lost', async (t) => {
  let lose = true;
  const server = await notion(t, {
    crash: (request) => {
      // The row is made, and the connection breaks before it is read back.
      if (!lose || request.method !== 'GET' || !request.url.startsWith('/v1/pages/row-2')) return false;
      return true;
    },
  });
  const book = journal();
  await assert.rejects(createRows(clientFor(server), CONFIG, RECORD, book));
  assert.equal(server.pages.size, 2);
  lose = false;
  const again = await createRows(clientFor(server), CONFIG, RECORD, book);
  assert.deepEqual([again.created, again.found, server.pages.size], [1, 2, 3]);

  server.add('twin', { properties: { 'Linear ID': { rich_text: [{ text: { content: 'TRIAL-1' } }] } } });
  await assert.rejects(createRows(clientFor(server), CONFIG, RECORD, journal()), /TRIAL-1: 2 rows have this Linear ID/);
});

const SEARCH = () => ({ search: INSIDE, parents: PARENTS });
const isCreate = (request) => request.method === 'POST' && request.url === '/v1/pages';
const linearIds = (server) => server.writes().filter(({ method, path }) => method === 'POST' && path === '/v1/pages')
  .map(({ body }) => body.properties['Linear ID'].rich_text[0].text.content);

test('a create whose answer is lost is looked for again after a restart, and makes no second row', async (t) => {
  const space = workspace();
  const sum = await builtRecord(space);
  let lost = false;
  const server = await notion(t, {
    ...SEARCH(), lag: { 'TRIAL-2': 2 },
    lose: (request, body) => {
      if (lost || !isCreate(request) || body.properties['Linear ID'].rich_text[0].text.content !== 'TRIAL-2') return false;
      lost = true;
      return true;
    },
  });
  const given = ['trial', '--token-file', space.token, '--config', space.config, '--stand-in', server.base, '--record', space.record, '--checksum', sum];
  const first = await run(given);
  assert.equal(first.code, 1);
  assert.match(first.err, /POST \/v1\/pages: no answer from Notion/);
  assert.equal(server.pages.size, 2);
  assert.equal(JSON.parse(readFileSync(`${space.record}.rows.json`)).pending, 'TRIAL-2');

  const before = server.calls.length;
  const second = await run(given);
  assert.equal(second.code, 0, second.all);
  assert.match(second.out, /1 created, 2 there before/);
  assert.deepEqual(linearIds(server), ['TRIAL-1', 'TRIAL-2', 'TRIAL-3']);
  assert.equal(server.pages.size, 3);
  // Two queries did not show the row yet, the third did.
  const after = steps(server, before);
  assert.deepEqual(after.slice(after.indexOf('look')).slice(0, 8),
    ['look', 'read row', 'read body', 'look', 'look', 'look', 'read row', 'read body']);
  assert.equal(JSON.parse(readFileSync(`${space.record}.rows.json`)).pending, null);
});

test('a create that never arrived is waited for, then made once', async (t) => {
  let broken = true;
  const server = await notion(t, { crash: (request) => broken && isCreate(request) });
  const book = journal();
  const waits = [];
  const client = createClient({ token: TOKEN, base: server.base, wait: async (time) => { waits.push(time); } });
  await assert.rejects(createRows(client, CONFIG, RECORD, book), /no answer/);
  assert.deepEqual([server.pages.size, book.pending, waits], [0, 'TRIAL-1', []]);
  broken = false;
  assert.equal((await createRows(client, CONFIG, RECORD, book)).created, 3);
  assert.deepEqual(waits, [10_000, 10_000, 10_000]);
  assert.equal(server.pages.size, 3);
});

test('a restart finds a row that it made, though a query does not show it yet', async (t) => {
  const server = await notion(t, { damage: { 'TRIAL-2': (body) => body.replace('short ', '') }, lag: { 'TRIAL-1': 1 } });
  const book = journal();
  await assert.rejects(createRows(clientFor(server), CONFIG, RECORD, book), /TRIAL-2/);
  await assert.rejects(createRows(clientFor(server), CONFIG, RECORD, book), /TRIAL-2: .*0 row\(s\) created now, 2 found/s);
  assert.deepEqual(linearIds(server), ['TRIAL-1', 'TRIAL-2']);
});

// Notion's documentation says that a query leaves out the trash. Nobody has seen
// it do so here, so both ways are tested.
for (const queryTrash of [false, true]) {
  const how = queryTrash ? 'queries show the trash' : 'queries leave out the trash';

  test(`a second trial starts after an undo, and so does a second undo (${how})`, async (t) => {
    const space = workspace();
    const sum = await builtRecord(space);
    const server = await notion(t, { ...SEARCH(), queryTrash });
    const given = ['--token-file', space.token, '--config', space.config, '--stand-in', server.base, '--record', space.record, '--checksum', sum];
    for (const live of [['row-1', 'row-2', 'row-3'], ['row-4', 'row-5', 'row-6']]) {
      const trial = await run(['trial', ...given]);
      assert.equal(trial.code, 0, trial.all);
      assert.match(trial.out, /3 created, 0 there before, 2 relation\(s\) set/);
      assert.deepEqual([...server.pages.values()].filter((page) => !page.in_trash).map(({ id }) => id), live);
      const undone = await run(['undo', ...given]);
      assert.equal(undone.code, 0, undone.all);
      assert.match(undone.out, /3 row\(s\) moved to the trash/);
    }
    assert.ok([...server.pages.values()].every((page) => page.in_trash));
  });

  test(`a row in the trash stops the run, but not the trial (${how})`, async (t) => {
    const server = await notion(t, { queryTrash });
    const book = journal();
    await createRows(clientFor(server), CONFIG, RECORD, book);
    server.pages.get('row-2').in_trash = true;
    await assert.rejects(createRows(clientFor(server), CONFIG, { ...RECORD, kind: 'run' }, book), /TRIAL-2: the row is in the trash/);
    assert.equal(server.pages.size, 3);
    const again = await createRows(clientFor(server), CONFIG, RECORD, book);
    assert.deepEqual([again.created, again.found, server.pages.size], [1, 2, 4]);
  });
}

const INSIDE = [
  { object: 'data_source', id: 'tickets-source', title: [{ plain_text: 'Tickets' }] },
  { object: 'data_source', id: 'projects-source', title: [{ plain_text: 'Projects' }] },
  { object: 'page', id: 'row', parent: { type: 'data_source_id', data_source_id: 'tickets-source' } },
  { object: 'page', id: 'doc', parent: { type: 'block_id', block_id: 'toggle' } },
];
const PARENTS = { toggle: { type: 'page_id', page_id: 'project-row' }, 'project-row': { type: 'data_source_id', data_source_id: 'projects-source' } };
const ONE_TOO_MANY = { object: 'page', id: 'diary', parent: { type: 'workspace', workspace: true }, properties: { Name: { type: 'title', title: [{ plain_text: 'Another page' }] } } };

test('F21: what lies inside the two databases is allowed, one page more is not', async (t) => {
  const good = await notion(t, { search: INSIDE, parents: PARENTS });
  assert.deepEqual(await reach(clientFor(good), CONFIG), { missing: [], inside: 4, outside: [] });
  const bad = await notion(t, { search: [...INSIDE, ONE_TOO_MANY], parents: PARENTS });
  assert.deepEqual((await reach(clientFor(bad), CONFIG)).outside, [{ type: 'page', id: 'diary', title: 'Another page' }]);
  // A parent that the token cannot see is not inside either.
  const hidden = await notion(t, { search: [...INSIDE, { object: 'page', id: 'lost', parent: { type: 'page_id', page_id: 'unseen' } }], parents: PARENTS });
  assert.equal((await reach(clientFor(hidden), CONFIG)).outside.length, 1);
});

test('F21: the script lists the page too many, and refuses to write', async (t) => {
  const space = workspace();
  const sum = await builtRecord(space);
  const server = await notion(t, { search: [...INSIDE, ONE_TOO_MANY], parents: PARENTS });
  const to = ['--token-file', space.token, '--config', space.config, '--stand-in', server.base];
  const listed = await run(['reach', ...to]);
  assert.equal(listed.code, 1);
  assert.match(listed.out, /Anything else: 1 item\(s\)\n {2}page diary Another page/);
  for (const command of ['trial', 'undo']) {
    const refused = await run([command, ...to, '--record', space.record, '--checksum', sum]);
    assert.equal(refused.code, 1);
    assert.match(refused.err, /outside Tickets and Projects. Nothing was written/);
  }
  assert.deepEqual(server.writes(), []);
  assert.ok(!listed.all.includes(TOKEN));
});

function assertNoToken(space, results) {
  for (const { all } of results) assert.ok(!all.includes(TOKEN), all);
  const files = readdirSync(space.folder, { recursive: true, withFileTypes: true }).filter((entry) => entry.isFile() && entry.name !== 'made-up-token');
  assert.ok(files.length > 1);
  for (const { parentPath, name } of files) assert.ok(!readFileSync(join(parentPath, name), 'utf8').includes(TOKEN), name);
}

test('F22: the token is in no output, record or log, through a success, a refusal and a crash', async (t) => {
  const space = workspace();
  const sum = await builtRecord(space);
  const start = (server, command, ...more) => run([command, '--token-file', space.token, '--config', space.config, '--stand-in', server.base, ...more]);
  const given = ['--record', space.record, '--checksum', sum];
  const search = { search: INSIDE, parents: PARENTS };

  const works = await notion(t, search);
  const success = await start(works, 'trial', ...given);
  assert.equal(success.code, 0, success.all);
  assert.match(success.out, /3 created, 0 there before, 2 relation\(s\) set/);
  assert.equal(works.pages.get('row-1').properties.Authorized.checkbox, false);

  // The stand-in repeats the whole request in its refusal, token included.
  const refusal = await start(await notion(t, { ...search, refuse: true }), 'trial', ...given);
  assert.equal(refusal.code, 1);
  assert.match(refusal.err, /401 unauthorized .*\[token\]/);

  const other = workspace();
  await builtRecord(other);
  const breaks = await notion(t, { ...search, crash: (request) => request.method === 'POST' && request.url === '/v1/pages' });
  const crash = await run(['trial', '--token-file', other.token, '--config', other.config, '--stand-in', breaks.base, '--record', other.record, '--checksum', sum]);
  assert.equal(crash.code, 1);
  assert.match(crash.err, /no answer from Notion/);
  // A write is not repeated blindly.
  assert.equal(breaks.writes().length, 1);

  assertNoToken(space, [success, refusal]);
  assertNoToken(other, [crash]);
});

test('F22: a token file named by mistake as another file shows none of its text', async (t) => {
  const server = await notion(t, SEARCH());
  const sumOfToken = createHash('sha256').update(`${TOKEN}\n`).digest('hex');
  const cases = {
    'the source': (space) => ['build', '--source', space.wrong, '--record', join(space.folder, 'new.json')],
    'the config of reach': (space, to) => ['reach', ...to, '--config', space.wrong],
    'the config of trial': (space, to, record) => ['trial', ...to, '--config', space.wrong, ...record],
    'the config of undo': (space, to, record) => ['undo', ...to, '--config', space.wrong, ...record],
    'the record': (space, to) => ['trial', ...to, '--config', space.config, '--record', space.wrong, '--checksum', sumOfToken],
    'the record of undo': (space, to) => ['undo', ...to, '--config', space.config, '--record', space.wrong, '--checksum', sumOfToken],
    'the list of rows': (space, to, record) => {
      space.file('record.json.rows.json', `${TOKEN}\n`);
      return ['trial', ...to, '--config', space.config, ...record];
    },
  };
  for (const [name, args] of Object.entries(cases)) {
    const space = workspace();
    const record = ['--record', space.record, '--checksum', await builtRecord(space)];
    space.wrong = space.file('wrong', `${TOKEN}\n`);
    const given = args(space, ['--token-file', space.token, '--stand-in', server.base], record);
    const held = new Set(['made-up-token', 'wrong', ...(name === 'the list of rows' ? ['record.json.rows.json'] : [])]);
    const { code, all } = await run(given);
    assert.equal(code, 1, name);
    assert.match(all, /is not JSON/, name);
    const written = readdirSync(space.folder).filter((file) => !held.has(file)).map((file) => readFileSync(join(space.folder, file), 'utf8'));
    for (const text of [all, ...written]) {
      for (let at = 0; at + 4 <= TOKEN.length; at++) assert.ok(!text.includes(TOKEN.slice(at, at + 4)), `${name}: ${text.slice(0, 300)}`);
    }
    assert.ok(!existsSync(join(space.folder, 'new.json')));
  }
  assert.deepEqual(server.writes(), []);
});

test('the trial can be undone, and leaves a row without a Linear ID alone', async (t) => {
  const space = workspace();
  const sum = await builtRecord(space);
  const server = await notion(t, { search: INSIDE, parents: PARENTS });
  const native = server.add('native', {});
  const given = ['--token-file', space.token, '--config', space.config, '--stand-in', server.base, '--record', space.record, '--checksum', sum];
  assert.equal((await run(['trial', ...given])).code, 0);
  const undone = await run(['undo', ...given]);
  assert.equal(undone.code, 0, undone.all);
  assert.match(undone.out, /3 row\(s\) moved to the trash/);
  assert.deepEqual([...server.pages.values()].map((page) => page.in_trash), [false, true, true, true]);
  assert.equal(native.in_trash, false);
  assert.ok(!existsSync(`${space.record}.rows.json`));

  const wrong = await run(['trial', ...given.slice(0, -1), '0'.repeat(64)]);
  assert.match(wrong.err, /not the one whose checksum was given/);
});

test('the trial refuses a record for the run', async (t) => {
  const space = workspace();
  const source = { ...JSON.parse(readFileSync(SOURCE)), kind: 'run' };
  const built = await run(['build', '--source', space.file('source.json', JSON.stringify(source)), '--record', space.record, '--config', space.config]);
  const server = await notion(t);
  const { code, err } = await run(['trial', '--token-file', space.token, '--config', space.config, '--stand-in', server.base,
    '--record', space.record, '--checksum', built.out.match(/Checksum: (\w+)/)[1]]);
  assert.equal(code, 1);
  assert.match(err, /This record is for the run/);
  assert.equal(server.calls.length, 0);
});

// Cutting before hiding leaves the first or the last part of the token.
const holdsPart = (text) => [...TOKEN].some((_, at) => at + 4 <= TOKEN.length && text.includes(TOKEN.slice(at, at + 4)));

test('F22: a token in the text of a row is not shown in part, in a stop or in the formatting list', async (t) => {
  const damages = {
    before: { TEXT: `> A ${TOKEN} in a quote.`, damage: (body) => body.replace('> A', 'A'), code: 0 },
    after: { TEXT: `Words, then ${TOKEN} end.`, damage: (body) => body.replace(' end.', ' stop.'), code: 1 },
    code: { TEXT: `Run \`make ${'x'.repeat(40)} ${TOKEN}\` now.`, damage: (body) => body.replace('make', 'take'), code: 1 },
  };
  for (const [name, { TEXT, damage, code }] of Object.entries(damages)) {
    const space = workspace();
    const source = JSON.parse(readFileSync(SOURCE));
    source.tickets[0].description = TEXT;
    const built = await run(['build', '--source', space.file('source.json', JSON.stringify(source)), '--record', space.record, '--config', space.config]);
    const server = await notion(t, { search: INSIDE, parents: PARENTS, damage: { 'TRIAL-1': damage } });
    const tried = await run(['trial', '--token-file', space.token, '--config', space.config, '--stand-in', server.base,
      '--record', space.record, '--checksum', built.out.match(/Checksum: (\w+)/)[1]]);
    assert.equal(tried.code, code, tried.all);
    if (code) assert.match(tried.err, /TRIAL-1: .*changed, at line 1 /);
    const list = readFileSync(`${space.record}.formatting.json`, 'utf8');
    if (!code) assert.match(list, /"line": 1/);
    assert.ok(!holdsPart(tried.all), `${name}: the output shows a part of the token`);
    assert.ok(!holdsPart(list), `${name}: the formatting list shows a part of the token`);
  }
});

test('F22: a message from Notion that quotes a part of the token does not show that part', async (t) => {
  const space = workspace();
  const source = JSON.parse(readFileSync(SOURCE));
  source.tickets[0].description = `Words, then ${TOKEN} end.`;
  const built = await run(['build', '--source', space.file('source.json', JSON.stringify(source)), '--record', space.record, '--config', space.config]);
  for (const quote of [20, 30, 40]) {
    const server = await notion(t, { ...SEARCH(), quote });
    const tried = await run(['trial', '--token-file', space.token, '--config', space.config, '--stand-in', server.base,
      '--record', space.record, '--checksum', built.out.match(/Checksum: (\w+)/)[1]]);
    assert.equal(tried.code, 1);
    assert.match(tried.err, /Notion answered 400 validation_error/);
    assert.ok(!holdsPart(tried.all), tried.err);
  }
});

test('F29: a token across the point where a listed command is cut is not shown in part', async () => {
  const space = workspace();
  const start = `cat ${space.token} `;
  const command = `${start}${'x'.repeat(290 - start.length)} ${TOKEN} and more`;
  space.file('one.jsonl', call('Bash', { command }));
  const { code, all } = await run(['sessions', '--token-file', space.token, '--in', join(space.folder, 'one.jsonl')]);
  assert.equal(code, 1);
  assert.match(all, /NOT ALLOWED Bash: cat .*x \[token/);
  assert.ok(!holdsPart(all.replaceAll(space.token, '')), 'the list of commands shows a part of the token');
});

test('F28: the token\'s value is refused as an argument, in the environment and through a pipe', async (t) => {
  const server = await notion(t);
  const to = ['--stand-in', server.base];
  const attempts = {
    'an option': [['reach', '--token', TOKEN, ...to]],
    'an option with =': [['reach', `--token=${TOKEN}`, ...to]],
    'the path option': [['reach', '--token-file', TOKEN, ...to]],
    'a bare argument': [['reach', TOKEN, ...to]],
    'a variable': [['reach', ...to], { env: { NOTION_TOKEN: TOKEN } }],
    'a variable with another name': [['reach', ...to], { env: { MADE_UP: TOKEN } }],
    'a pipe': [['reach', ...to], { input: TOKEN }],
  };
  for (const [name, [args, given]] of Object.entries(attempts)) {
    const { code, all } = await run(args, given);
    assert.equal(code, 1, name);
    assert.match(all, /give the path of that file with --token-file/, name);
    assert.ok(!all.includes(TOKEN), name);
  }
  // A path that is a pipe in disguise.
  const pipe = await run(['reach', '--token-file', '/dev/stdin', ...to], { input: TOKEN });
  assert.equal(pipe.code, 1);
  assert.match(pipe.err, /not a regular file/);
  assert.equal(server.calls.length, 0);
});

test('F28: a variable is refused even when the file is right, and so is a file others can read', async (t) => {
  const space = workspace();
  const server = await notion(t);
  const args = ['reach', '--token-file', space.token, '--config', space.config, '--stand-in', server.base];
  assert.match((await run(args, { env: { NOTION_API_KEY: 'x' } })).err, /Remove the environment variable NOTION_API_KEY/);
  chmodSync(space.token, 0o644);
  assert.match((await run(args)).err, /chmod 600/);
  assert.equal(server.calls.length, 0);
});

test('a real token never goes to a stand-in, nor any token to another host', () => {
  assert.throws(() => createClient({ token: 'ntn_x', base: 'http://127.0.0.1:1' }), /invented tokens only/);
  assert.throws(() => createClient({ token: TOKEN, base: 'https://example.com' }), /nowhere else/);
});

const call = (name, input) => JSON.stringify({ type: 'assistant', message: { content: [{ type: 'tool_use', name, input }] } });

test('F29: the search reports a token in a record, and a command that loads the file', async () => {
  const space = workspace();
  const path = space.token;
  const start = `node scripts/migrate-linear.mjs reach --token-file ${path}`;
  mkdirSync(join(space.folder, 'clean'));
  space.file('clean/one.jsonl', [
    call('Bash', { command: start }),
    call('Bash', { command: `cd /made/up && ${start} 2>&1 | tail -5` }),
    call('Bash', { command: `git -C /made/up check-ignore -v ${path}` }),
    call('Bash', { command: `node scripts/migrate-linear.mjs reach --token-file=${path}` }),
    call('Bash', { command: `node scripts/migrate-linear.mjs reach --token-file "/a folder/${path}" --config c.json` }),
    call('Bash', { command: 'ls' }),
    call('Write', { file_path: '/made/up/plan.md', content: `Put it in ${path}` }),
  ].join('\n'));
  const search = (...folders) => run(['sessions', '--token-file', path, ...folders.flatMap((folder) => ['--in', join(space.folder, folder)])]);
  const clean = await search('clean');
  assert.equal(clean.code, 0, clean.all);
  assert.match(clean.out, /Session records searched: 1,/);
  assert.match(clean.out, /Token found: 0 time/);
  assert.match(clean.out, /name the token file: 5\n/);
  assert.match(clean.out, /text mentions it: 1\n/);

  mkdirSync(join(space.folder, 'dirty'));
  space.file('dirty/holds.jsonl', JSON.stringify({ type: 'user', message: { content: [{ type: 'tool_result', content: `it is ${TOKEN}` }] } }));
  const bad = [
    `T=$(cat ${path}); echo done`, `cat ${path}`, `node scripts/migrate-linear.mjs reach < ${path}`,
    `git check-ignore ${path} && cat ${path}`, `node -e "x" ${path}`,
    // Starts of the script that take the file for something else.
    `node scripts/migrate-linear.mjs build --source ${path} --record out.json`, `${start} --config=${path}`,
    `node scripts/migrate-linear.mjs reach --token-file other --config "${path}"`,
  ];
  space.file('dirty/loads.jsonl', [
    ...bad.map((command) => call('Bash', { command })),
    call('Read', { file_path: path }),
    JSON.stringify({ type: 'response_item', payload: { type: 'function_call', name: 'exec_command', arguments: JSON.stringify({ cmd: `head ${path}` }) } }),
  ].join('\n'));
  const dirty = await search('clean', 'dirty');
  assert.equal(dirty.code, 1);
  assert.match(dirty.out, /Session records searched: 3,/);
  assert.match(dirty.out, /Token found: 1 time\(s\)\n {2}1 in .*holds\.jsonl/);
  assert.equal(dirty.out.match(/NOT ALLOWED/g).length, bad.length + 2);
  assert.match(dirty.out, /NOT ALLOWED Bash: T=\$\(cat /);
  assert.ok(!dirty.all.includes(TOKEN));

  mkdirSync(join(space.folder, 'empty'));
  assert.match((await search('empty')).err, /nothing was searched/);
});

test('F23: a token that Notion refuses is confirmed, one that works is not', async (t) => {
  const space = workspace();
  const ask = async (given) => run(['revoked', '--token-file', space.token, '--stand-in', (await notion(t, given)).base]);
  const refused = await ask({ refuse: true });
  assert.equal(refused.code, 0);
  assert.match(refused.out, /refuses the token/);
  assert.equal((await ask({})).code, 1);
  assert.ok(!refused.all.includes(TOKEN));
});

// --- a project page that already has text --------------------------------

const PAGE_TEXT = '## Vision\n\nThe owner\'s own text, with <b>bold</b> and a list:\n\n- one\n- two';
const SECTION = buildSection([
  {
    name: 'Example importer', team: 'A', status: 'In Progress', priority: 'High', lead: 'Person One', targetDate: '2027-02-01',
    description: 'Reads `notes.md` and writes **rows**.', links: [{ url: 'https://example.com/a', title: 'A link' }],
    milestones: [{ name: 'First release', description: 'The first.' }],
  },
  { name: 'Second example', team: 'A', status: 'Backlog' },
], { date: '2027-01-05' });
const PROJECT = { page: 'project-page', section: SECTION };

async function projectPage(t) {
  const server = await notion(t);
  const page = server.add('project-page', { parent: { type: 'data_source_id', data_source_id: 'projects-source' }, markdown: PAGE_TEXT });
  return { server, page, client: clientFor(server), before: structuredClone(page.properties) };
}

test('F27: the section is added once, and the rest of the page stays as it was', async (t) => {
  const { server, page, client, before } = await projectPage(t);
  assert.equal(await writeSection(client, PROJECT), 'written');
  assert.ok(page.markdown.startsWith(PAGE_TEXT));
  for (const part of ['### Example importer', 'Status: In Progress', 'Priority: High', 'Lead: Person One', 'Target date: 2027-02-01', '[A link](https://example.com/a)', 'Milestone: First release', '### Second example']) {
    assert.equal(page.markdown.split(part).length, 2, part);
  }
  const once = page.markdown;
  assert.equal(await writeSection(client, PROJECT), 'there');
  assert.equal(page.markdown, once);
  assert.equal(server.writes().length, 1);
  assert.deepEqual(page.properties, before);
  assert.equal(server.pages.size, 1);
});

test('F27: a section cut off half way stops the run and changes nothing, and is written once after it is deleted', async (t) => {
  const { server, page, client } = await projectPage(t);
  await writeSection(client, PROJECT);
  const whole = page.markdown;
  page.markdown = `${whole.slice(0, whole.indexOf('Target date'))}\n</toggle>`;
  const half = page.markdown;
  await assert.rejects(writeSection(client, PROJECT), /project page project-page: .*delete the whole section/s);
  assert.equal(page.markdown, half);
  assert.equal(server.writes().length, 1);
  page.markdown = PAGE_TEXT;
  assert.equal(await writeSection(client, PROJECT), 'written');
  assert.equal(page.markdown, whole);
});

test('F30: undo takes the section away and leaves the rest of the page', async (t) => {
  const { page, client } = await projectPage(t);
  page.markdown = `${PAGE_TEXT}\n\n${render(SECTION)}\n\nText the owner wrote below it.`;
  assert.equal(await removeSection(client, PROJECT), 'removed');
  assert.equal(page.markdown.replace(/\n+/g, '\n'), `${PAGE_TEXT}\n\nText the owner wrote below it.`.replace(/\n+/g, '\n'));
  assert.equal(page.in_trash, false);
  assert.equal(await removeSection(client, PROJECT), 'none');
});

test('F30: undo leaves a section that holds the owner\'s text, and says so', async (t) => {
  const { server, page, client } = await projectPage(t);
  page.markdown = `${PAGE_TEXT}\n\n${render(SECTION).replace('### Second example', 'A note by the owner.\n\n### Second example')}`;
  const before = page.markdown;
  assert.equal(await removeSection(client, PROJECT), 'left');
  assert.equal(page.markdown, before);
  assert.equal(page.in_trash, false);
  assert.deepEqual(server.writes(), []);
});
