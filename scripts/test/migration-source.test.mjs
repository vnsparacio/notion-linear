// The dry run: pages from the Linear connector become the source, the record and
// the report, and whatever has no rule is listed (F15, F17). All of it is made up.
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SELECT, buildSource, readPages } from '../migration/source.mjs';
import { buildRecord, buildTicket, prepare } from '../migration/record.mjs';
import { reportText, totals } from '../migration/report.mjs';
import { compareStatuses } from '../migration/plan.mjs';
import { readApproval, whyNotApprovable, writeApproval } from '../migration/approval.mjs';

const CONFIG = JSON.parse(readFileSync(new URL('./fixtures/notion-migration/config.json', import.meta.url)));
const RULES = CONFIG.migration;
const SCRIPT = fileURLToPath(new URL('../migrate-linear.mjs', import.meta.url));
const root = mkdtempSync(join(tmpdir(), 'migration-source-'));
after(() => rmSync(root, { recursive: true, force: true }));
let folders = 0;

const empty = (select) => Object.fromEntries(Object.keys(select).map((name) => [name, null]));
const person = (name) => ({ id: `user-${name}`, name });
function issue(identifier, extra = {}) {
  const key = identifier.split('-')[0];
  return {
    ...empty(SELECT.issues), id: `id-${identifier}`, identifier, title: `Made-up ${identifier}`, description: 'Text.', url: 'https://linear.app/x',
    team: { id: `team-${key}`, name: `Team ${key}`, key }, status: 'Done', statusType: 'completed', priority: 'No priority',
    createdAt: '2026-10-01T08:00:00.000Z', completedAt: '2026-10-02T08:00:00.000Z', updatedAt: '2026-10-03T08:00:00.000Z',
    labels: [], comments: [], relations: [], pullRequests: [], attachments: [], subscribers: [], trashed: false,
    subIssues: { page: { offset: 0, count: 0, totalCount: 0, hasMore: false }, items: [] },
    stateHistory: [
      { state: { name: 'Backlog' }, startedAt: '2026-10-01T08:00:00.000Z', endedAt: '2026-10-02T08:00:00.000Z' },
      { state: { name: 'Done' }, startedAt: '2026-10-02T08:00:00.000Z' },
    ],
    ...extra,
  };
}
const project = (name, extra = {}) => ({
  ...empty(SELECT.projects), id: `id-${name}`, name, status: { id: 's', name: 'Backlog' }, priority: 'No priority', teams: [{ key: 'A' }],
  links: [], milestones: [], updates: [], members: [], ...extra,
});

function pages(issues, projects = [], { size = 2 } = {}) {
  const folder = join(root, String(++folders));
  mkdirSync(folder);
  for (const key of new Set(issues.map((item) => item.team.key))) {
    const own = issues.filter((item) => item.team.key === key);
    for (let at = 0; at < own.length; at += size) {
      const items = own.slice(at, at + size);
      writeFileSync(join(folder, `issues-${key}-${at}.json`), JSON.stringify({ page: { offset: at, count: items.length, hasMore: at + size < own.length }, issues: items }));
    }
  }
  writeFileSync(join(folder, 'projects.json'), JSON.stringify({ totalCount: projects.length, page: { offset: 0, count: projects.length, hasMore: false }, projects }));
  return folder;
}
const sourceOf = (issues, projects) => buildSource(readPages(pages(issues, projects)));
function dryRun(issues, projects, rules = RULES) {
  const problems = [];
  return { record: buildRecord(sourceOf(issues, projects), '2027-01-05', rules, { problems }), problems };
}

test('a ticket from the connector becomes a source ticket', () => {
  const { tickets: [ticket], linearProjects } = sourceOf([
    issue('A-1', {
      labels: [{ id: 'l', name: 'Bug' }], project: { id: 'p', name: 'Example importer' }, projectMilestone: { id: 'm', name: 'First' },
      relations: [
        { relationType: 'blockedBy', direction: 'inbound', issue: { identifier: 'A-2' } },
        { relationType: 'related', direction: 'inbound', issue: { identifier: 'A-3' } },
        { relationType: 'duplicate', direction: 'outbound', issue: { identifier: 'A-2' } },
      ],
      pullRequests: [{ url: 'https://github.com/example/app/pull/7', title: 'Seven', openedAt: '2026-10-02T00:00:00Z' }],
      attachments: [{ title: 'A picture', url: 'https://uploads.linear.app/a/b?signature=made.up', createdAt: '2026-10-02T00:00:00Z' }],
      comments: [{ body: 'One.', author: person('One'), createdAt: '2026-10-02T09:00:00Z', replies: [{ body: 'Two.', author: person('Two'), createdAt: '2026-10-02T10:00:00Z' }] }],
      creator: person('One'), assignee: person('Two'),
    }),
    issue('A-2', { relations: [
      { relationType: 'blocks', direction: 'outbound', issue: { identifier: 'A-1' } }, { relationType: 'duplicate', direction: 'inbound', issue: { identifier: 'A-1' } },
    ] }),
    issue('A-3', { relations: [{ relationType: 'related', direction: 'outbound', issue: { identifier: 'A-1' } }], parentIssue: null }),
  ], [project('Example importer', { description: 'Short.', content: 'Long.', milestones: [{ name: 'First', description: 'M.' }], updates: [{ createdAt: '2026-10-05T00:00:00Z' }] })]);
  assert.deepEqual([ticket.team, ticket.project, ticket.milestone, ticket.labels], ['A', 'Example importer', 'First', ['Bug']]);
  assert.deepEqual([ticket.blockedBy, ticket.related, ticket.duplicateOf], [['A-2'], ['A-3'], 'A-2']);
  assert.deepEqual(ticket.history, [
    { at: '2026-10-01T08:00:00.000Z', from: null, to: 'Backlog' }, { at: '2026-10-02T08:00:00.000Z', from: 'Backlog', to: 'Done' },
  ]);
  assert.equal(ticket.closedAt, '2026-10-02T08:00:00.000Z');
  // The signature is a key that expires, not a part of the address.
  assert.deepEqual(ticket.links, [{ url: 'https://uploads.linear.app/a/b', title: 'A picture' }]);
  assert.deepEqual(ticket.comments, [{ at: '2026-10-02T09:00:00Z', author: 'One', body: 'One.', replies: [{ at: '2026-10-02T10:00:00Z', author: 'Two', body: 'Two.' }] }]);
  assert.deepEqual([linearProjects[0].shortDescription, linearProjects[0].description, linearProjects[0].team], ['Short.', 'Long.', 'A']);
});

test('pages that are not the whole of Linear are refused', () => {
  const three = [issue('A-1'), issue('A-2'), issue('A-3')];
  const lost = pages(three);
  rmSync(join(lost, 'issues-A-2.json'));
  assert.throws(() => readPages(lost), /A: the last page is missing/);
  const gap = pages([...three, issue('A-4'), issue('A-5')]);
  rmSync(join(gap, 'issues-A-2.json'));
  assert.throws(() => readPages(gap), /A: the page that starts at 2 is missing/);
  assert.throws(() => readPages(pages([issue('A-1'), issue('A-1')])), /A-1 is there twice/);
  const { dueDate, ...without } = issue('A-1');
  assert.throws(() => buildSource(readPages(pages([without]))), /did not give the field "dueDate"/);
  const cut = issue('A-1', { comments: { page: { offset: 0, count: 1, totalCount: 2, hasMore: true }, items: [] } });
  assert.throws(() => buildSource(readPages(pages([cut]))), /A-1: .*comments.* not whole/);
  assert.throws(() => buildSource(readPages(pages([issue('A-1', { description: '[lines 1-3 of 17]\nText' })]))), /A-1: .*cut/);
});

test('F15: everything with no rule is listed, each with its place, and nothing is left out in silence', () => {
  const { record, problems } = dryRun([
    issue('A-1', { estimate: '3' }),
    issue('A-2', { labels: [{ name: 'source: Somebody' }] }),
    issue('A-3', { status: 'Waiting', statusType: 'started', completedAt: null }),
    issue('A-4', { description: 'An <odd-tag id="1" /> and <u>this</u>.' }),
    issue('A-5', { description: 'See <pull-request id="pr-9" label="A title" href="https://linear.app/x" />.' }),
    issue('A-6', { comments: [{ body: 'x', author: person('One'), createdAt: '2026-10-02T09:00:00Z', isResolved: true, replies: [] }] }),
    issue('A-7', { labels: [{ name: 'lane: new' }], status: 'Backlog', statusType: 'backlog', completedAt: null }),
    issue('A-8', { labels: [{ name: 'lane: new' }] }),
    issue('A-9', { relations: [{ relationType: 'similar', direction: 'outbound', issue: { identifier: 'A-1' } }] }),
    issue('Z-1'),
    issue('B-1', { relations: [{ relationType: 'blockedBy', direction: 'inbound', issue: { identifier: 'B-9' } }] }),
  ], [project('Example importer', { startDate: '2026-10-01' })]);
  const found = problems.map(({ kind, where, what }) => `${kind} | ${where} | ${what}`).join('\n');
  for (const part of [
    /field \| A-1 \| .*estimate/, /label \| A-2 \| .*source: Somebody/, /status \| A-3 \| .*Waiting/, /tag \| A-4 \| .*odd-tag/, /tag \| A-4 \| .*<u>/,
    /pull request tag \| A-5 \| .*pr-9.*A title/, /field \| A-6 \| .*isResolved/, /label \| A-7 \| .*lane: new/, /relation \| A-9 \| .*similar/,
    /team \| Z-1 \|/, /relation \| B-1 \| .*B-9/, /field \| Example importer \| .*startDate/,
  ]) assert.match(found, part);
  // A lane that only closed tickets use is text, by the plan.
  assert.doesNotMatch(found, /A-8/);
  assert.equal(problems.length, 12, found);
  assert.deepEqual(record.problems, problems);
  // The rest is there to read, and it cannot be approved.
  assert.equal(record.tickets.length, 9);
  assert.match(whyNotApprovable(record), /12 item\(s\) have no rule/);
});

test('F15: two labels for one property are listed with the rest, and the record is written but cannot be approved', () => {
  const rules = { ...RULES, labels: { ...RULES.labels, 'lane: export': { Workstream: 'exporter' } } };
  const two = (...names) => ({ labels: names.map((name) => ({ name })) });
  const { record, problems } = dryRun([
    issue('A-1', two('Bug', 'Improvement')), issue('A-2', two('source: human', 'source: product scout')), issue('A-3', two('lane: import', 'lane: export')),
    issue('A-4', two('Bug', 'Bug')), issue('A-5', { estimate: '3' }), issue('A-6', two('Bug', 'other')),
  ], [], rules);
  assert.deepEqual(problems.map(({ kind, where, what }) => [kind, where, what]), [
    ['label', 'A-1', 'two labels for Type: the second is "Improvement"'],
    ['label', 'A-2', 'two labels for Source: the second is "source: product scout"'],
    ['label', 'A-3', 'two labels for Workstream: the second is "lane: export"'],
    ['label', 'A-4', 'two labels for Type: the second is "Bug"'],
    ['field', 'A-5', 'the ticket field "estimate" has no rule'],
  ]);
  assert.equal(record.tickets.length, 6);
  // The first one has the property. The second is kept in the text, so the record holds both.
  assert.equal(record.tickets[0].properties.Type, 'Bug');
  assert.match(record.tickets[0].body, /^Linear labels: Improvement$/m);
  assert.match(whyNotApprovable(record), /5 item\(s\) have no rule/);
  assert.match(reportText(record, rules), /two labels for Workstream: the second is "lane: export"\. 1 time\(s\), in: A-3/);
});

test('F15: a text that breaks the sections of the body is listed too', () => {
  // The code block looks closed by a line that is a quote.
  const text = '```\n> ```\nq';
  const { record, problems } = dryRun([issue('A-1', { description: text }), issue('A-2', { estimate: '3' })], [project('Example importer', { content: text })]);
  assert.deepEqual(problems.map(({ kind, where }) => [kind, where]), [['text', 'A-1'], ['field', 'A-2'], ['text', 'the project page of team A']]);
  assert.equal(record.tickets.length, 2);
  assert.match(whyNotApprovable(record), /3 item\(s\) have no rule/);
});

test('data that is in its place is never taken for a mistake in building the record', () => {
  const { record, problems } = dryRun([
    // A line of the description that reads like the one the record writes.
    issue('A-1', { description: 'Linear labels: none yet', labels: [{ name: 'tech-debt' }] }),
    issue('A-2', { pullRequests: [{ url: 'https://github.com/example/app/pull/7 ', title: 'Seven', openedAt: '2026-10-02T00:00:00Z' }] }),
    issue('A-3', { labels: [{ name: 'said nothing' }] }),
  ], [], { ...RULES, labels: { ...RULES.labels, 'said nothing': {} } });
  assert.deepEqual(problems, []);
  assert.match(record.tickets[0].body, /^Linear labels: tech-debt$/m);
  assert.match(record.tickets[1].body, /\(https:\/\/github\.com\/example\/app\/pull\/7%20\)/);
  assert.match(record.tickets[2].body, /^Linear labels: said nothing$/m);
});

test('F15: the answer of the owner goes in the config, and settles the item', () => {
  const rules = {
    ...RULES,
    noRule: {
      fields: { 'ticket.estimate': 'drop', 'project.startDate': { line: 'Start date' } },
      tags: { u: 'unwrap', 'odd-tag': 'literal', 'linear-image': { link: 'Image in Linear' } },
      pullRequests: { 'pr-9': 'https://github.com/example/app/pull/9' },
    },
  };
  const { record, problems } = dryRun([
    issue('A-1', { estimate: '3', description: 'An <odd-tag id="1" /> and <u>[this](<https://example.com/a>)</u>.' }),
    issue('A-2', { description: 'See <pull-request id="pr-9" label="A [title]" href="https://linear.app/x" />.\n\n<linear-image quality="x">{"attrs":{"src":"https://uploads.linear.app/a/b"}}</linear-image>' }),
  ], [project('Example importer', { startDate: '2026-10-01' })], rules);
  assert.deepEqual(problems, []);
  assert.match(record.tickets[0].body, /^An \\<odd-tag id="1" \/> and \[this\]\(https:\/\/example\.com\/a\)\.\n/);
  assert.match(record.tickets[1].body, /^See \[A \\\[title\\\]\]\(https:\/\/github\.com\/example\/app\/pull\/9\)\.\n\n\[Image in Linear\]\(https:\/\/uploads\.linear\.app\/a\/b\)\n/);
  assert.match(record.projects.find(({ team }) => team === 'A').section, /Start date: 2026-10-01/);
  assert.equal(record.dropped['ticket.estimate'], 1);
});

test('a pull request tag becomes a link to GitHub, in a description and a comment, and stays as it is in code', () => {
  const tag = (label) => `<pull-request id="p" label="${label}" href="https://linear.app/review/x" />`;
  const link = '[example/app.js#12](https://github.com/example/app.js/pull/12)';
  const ticket = {
    identifier: 'A-1', team: 'A', title: 'x', status: 'Backlog', statusType: 'backlog', createdAt: '2026-10-01T08:00:00Z',
    description: `Merged in ${tag('example/app.js#12')}.\n\n- **${tag('example/app.js#12')}** too`,
    comments: [{ at: '2026-10-02T08:00:00Z', author: 'One', body: `See ${tag('example/app.js#12')}`, replies: [{ at: '2026-10-02T09:00:00Z', author: 'One', body: tag('example/app.js#12') }] }],
  };
  const { body, changes } = buildTicket(ticket, { kind: 'run', date: '2027-01-05', rules: RULES });
  assert.equal(body.split(link).length, 5);
  assert.doesNotMatch(body, /pull-request|linear\.app/);
  assert.ok(changes.some(({ after }) => after.includes(link)));
  for (const code of [`\`${tag('example/app#12')}\``, `\`\`\`\n${tag('example/app#12')}\n\`\`\``]) assert.equal(prepare(code), code);
  for (const label of ['A title', 'app#12', 'example/app#x', 'example/app']) {
    assert.throws(() => buildTicket({ ...ticket, description: tag(label) }, { kind: 'run', date: '2027-01-05', rules: RULES }), /A-1: .*pull-request/, label);
  }
});

test('a tag in the label of a link and a setting in a comment have no rule either', () => {
  const found = [];
  const notes = { problem: (kind, what) => found.push(what) };
  assert.equal(prepare('[<u>More</u>](https://example.com/a)', [], notes), '[\\<u>More\\</u>](https://example.com/a)');
  assert.equal(prepare('<!-- linear:table-colwidths:200,200 -->\n| a |', [], notes), '\\<!-- linear:table-colwidths:200,200 -->\n| a |');
  assert.equal(prepare('[`<u>` as code](https://example.com/a)', [], {}), '[`<u>` as code](https://example.com/a)');
  assert.match(found.join(), /<u>.*<linear:table-colwidths>/);
  const answers = { tags: { u: 'unwrap', 'linear:table-colwidths': 'unwrap' } };
  assert.equal(prepare('[<u>More</u>](https://example.com/a)', [], answers), '[More](https://example.com/a)');
  assert.equal(prepare('<!-- linear:table-colwidths:200,200 -->\n| a |', [], answers), '| a |');
  // Another comment is text.
  assert.equal(prepare('<!-- note -->', [], {}), '\\<!-- note -->');
});

test('words in angle brackets are text, not a tag', () => {
  assert.equal(prepare('Coming in <ticket code>, on <date>.'), 'Coming in \\<ticket code>, on \\<date>.');
});

test('F17: a file stored in Linear is linked in the body, and the ticket is on the list', () => {
  const { record } = dryRun([
    issue('A-1', { description: 'See [the plan](https://uploads.linear.app/a/plan).' }), issue('A-2'),
    issue('A-3', { attachments: [{ title: 'A picture', url: 'https://uploads.linear.app/a/pic?signature=x', createdAt: '2026-10-02T00:00:00Z' }] }),
  ]);
  assert.deepEqual(record.tickets.map(({ files }) => files), [['https://uploads.linear.app/a/plan'], [], ['https://uploads.linear.app/a/pic']]);
  for (const { files, body } of record.tickets) for (const file of files) assert.ok(body.includes(file));
  const report = reportText(record, RULES);
  assert.match(report, /## Files stored in Linear \(2 tickets\)\n\n- A-1: https:\/\/uploads\.linear\.app\/a\/plan\n- A-3: /);
});

test('the report has a line for each row, the lists for the owner, and the totals with the difference', () => {
  const { record } = dryRun([
    issue('A-1', { labels: [{ name: 'owner-only' }, { name: 'agent-deep' }, { name: 'lane: import' }], status: 'In Progress', statusType: 'started', completedAt: null }),
    issue('A-2', { status: 'Ready for Agent', statusType: 'unstarted', completedAt: null }),
    issue('A-3', { labels: [{ name: 'owner-only' }], project: { name: 'Example importer' }, assignee: person('One') }), issue('B-1'),
  ], [project('Example importer', { updates: [{ createdAt: '2026-10-05T00:00:00Z' }] })]);
  assert.deepEqual(record.projects.map(({ team, name, repo, page, section }) => [team, name, repo, page, !!section]), [
    ['A', 'Example app', 'example/app', 'project-a', true], ['B', 'Example project', 'example/project', null, false], ['D', 'Example tracker', 'example/tracker', 'project-d', false],
  ]);
  const report = reportText(record, RULES);
  assert.match(report, /\| B \| Example project \| example\/project \| new \| none \|/);
  assert.match(report, /\| A \| Example app \| example\/app \| exists \| 1 Linear project\(s\) \|/);
  assert.match(report, /## Re-authorization list \(2 tickets\)/);
  assert.match(report, /- A-1: In Progress in Linear; suggested Route deep, Runner Codex/);
  assert.match(report, /- A-2: Ready for Agent in Linear; suggested Route none, Runner none/);
  assert.doesNotMatch(report, /- A-3: Done in Linear/);
  assert.match(report, /1 project update\(s\)/);
  assert.match(report, /\*\*Workstream:\*\* importer/);
  assert.match(report, /\*\*Repo:\*\* example\/app, example\/project, example\/tracker/);
  assert.match(report, /\| Tickets \| A \| 2 \| 3 \| \+1 \|/);
  assert.match(report, /\| Tickets \| B \| 1 \| 1 \| 0 \|/);
  assert.ok(report.indexOf('| Tickets | A |') < report.indexOf('| Tickets | B |'), 'changed totals come first');
  const all = totals(record);
  assert.deepEqual(all.Tickets, { A: 3, B: 1 });
  assert.deepEqual(all['Status Done'], { A: 1, B: 1 });
});

test('the owner approves one record, by its checksum, and an unsettled or changed one not at all', () => {
  const file = join(root, 'approved.json');
  const sum = 'a'.repeat(64);
  assert.throws(() => writeApproval(file, sum, 'yes'), /not approved/i);
  assert.equal(readApproval(file, sum), null);
  writeApproval(file, sum, 'aaaaaaaa');
  assert.ok(readApproval(file, sum).approvedAt);
  assert.equal(readApproval(file, 'b'.repeat(64)), null);
  const { record } = dryRun([issue('A-1')]);
  assert.equal(whyNotApprovable(record), null);
  assert.match(whyNotApprovable({ ...record, code: 'other' }), /made again/);
  assert.match(whyNotApprovable({ ...record, kind: 'trial' }), /trial/);
});

test('the commands of the dry run: source, build with its report, and approve only at a terminal', () => {
  const folder = pages([issue('A-1'), issue('A-2', { estimate: '3' })]);
  const at = (name) => join(folder, '..', `${folders}-${name}`);
  writeFileSync(at('config.json'), JSON.stringify(CONFIG));
  const start = (...args) => spawnSync(process.execPath, [SCRIPT, ...args], { encoding: 'utf8', env: { PATH: process.env.PATH, HOME: process.env.HOME } });
  const fields = JSON.parse(start('fields').stdout);
  assert.ok(fields.issues.dueDate && fields.projects.content);
  const made = start('source', '--pages', folder, '--source', at('source.json'));
  assert.equal(made.status, 0, made.stderr);
  assert.match(made.stdout, /A: 2 ticket\(s\)/);
  const args = ['--record', at('record.json'), '--config', at('config.json')];
  const stopped = start('build', '--source', at('source.json'), ...args);
  assert.equal(stopped.status, 1);
  assert.match(stopped.stderr, /1 item\(s\) have no rule/);
  assert.match(stopped.stdout, /field: 1/);
  assert.match(readFileSync(`${at('record.json')}.report.md`, 'utf8'), /## Without a rule \(1\)[\s\S]*estimate.*in: A-2/);
  const sum = stopped.stdout.match(/Checksum: ([0-9a-f]{64})/)[1];
  const approve = start('approve', '--record', at('record.json'), '--checksum', sum);
  assert.equal(approve.status, 1);
  assert.match(approve.stderr, /The owner gives the approval, in a terminal window of their own/);
  assert.ok(!existsSync(`${at('record.json')}.approval.json`));

  // F16: a later read with the same dates, then with one changed and one gone.
  const same = ['unchanged', '--record', at('record.json'), '--checksum', sum, '--pages'];
  assert.match(start(...same, folder).stdout, /the same 2 ticket\(s\), each with the same last-updated time/i);
  const later = start(...same, pages([issue('A-1', { updatedAt: '2026-12-01T00:00:00Z' }), issue('A-3')]));
  assert.equal(later.status, 1);
  assert.match(later.stdout, /A-1: changed[\s\S]*A-2: gone[\s\S]*A-3: new/);
});

test('the table of statuses in the config has to be the one in the plan', () => {
  const plan = readFileSync(new URL('../../docs/migration-plan.md', import.meta.url), 'utf8');
  const { open, closed } = RULES.statuses;
  assert.doesNotThrow(() => compareStatuses(RULES.statuses, plan));
  assert.throws(() => compareStatuses({ open: { ...open, Rework: 'Backlog' }, closed }, plan), /"Rework".*"Backlog" in the config.*"Rework" in the plan/);
  assert.throws(() => compareStatuses({ open, closed: { ...closed, canceled: 'Done' } }, plan), /"canceled".*"Done" in the config.*"Canceled" in the plan/);
  assert.throws(() => compareStatuses({ open: { ...open, Waiting: 'Backlog' }, closed }, plan), /"Waiting".*nothing in the plan/);
  const { Watch, ...without } = open;
  assert.throws(() => compareStatuses({ open: without, closed }, plan), /"Watch".*nothing in the config/);
  // Every one is named, and a plan with no table, or with two answers, is no plan.
  assert.throws(() => compareStatuses({ open: { ...without, Rework: 'Backlog' }, closed }, plan), /"Rework"[\s\S]*"Watch"/);
  assert.throws(() => compareStatuses(RULES.statuses, '# A plan\n'), /no table of statuses/);
  assert.throws(() => compareStatuses(RULES.statuses, plan.replace('| Watch | Watch |', '| Watch | Watch | 0 | - | - | - |\n| Watch | Backlog |')), /"Watch" twice/);
});

test('Ready for Agent is never a target, whatever the plan says', () => {
  for (const statuses of [
    { ...RULES.statuses, open: { ...RULES.statuses.open, Todo: 'Ready for Agent' } }, { ...RULES.statuses, closed: { ...RULES.statuses.closed, completed: 'Ready for Agent' } },
  ]) assert.throws(() => dryRun([issue('A-1')], [], { ...RULES, statuses }), /(Todo|completed)" to Ready for Agent/);
});

test('build refuses a config whose statuses are not those of the plan, and writes nothing', () => {
  const at = (name) => join(root, `plan-${name}`);
  const plan = readFileSync(new URL('../../docs/migration-plan.md', import.meta.url), 'utf8');
  writeFileSync(at('source.json'), JSON.stringify(sourceOf([issue('A-1')])));
  const build = (name, statuses, ...more) => {
    writeFileSync(at('config.json'), JSON.stringify({ ...CONFIG, migration: { ...RULES, statuses } }));
    return spawnSync(process.execPath, [SCRIPT, 'build', '--source', at('source.json'), '--config', at('config.json'), '--record', at(name), ...more], { encoding: 'utf8', env: { PATH: process.env.PATH, HOME: process.env.HOME } });
  };
  const other = { ...RULES.statuses, open: { ...RULES.statuses.open, Todo: 'Triage' } };
  const refused = build('a.json', other);
  assert.equal(refused.status, 1);
  assert.match(refused.stderr, /"Todo" goes to "Triage" in the config and to "Backlog" in the plan/);
  assert.ok(!existsSync(at('a.json')));
  // Somebody else's plan.
  writeFileSync(at('own.md'), plan.replace('| Todo | Backlog (no equivalent) |', '| Todo | Triage |'));
  assert.equal(build('b.json', other, '--plan', at('own.md')).status, 0);
  writeFileSync(at('own.md'), plan.replace('| Todo | Backlog (no equivalent) |', '| Todo | Ready for Agent |'));
  const queued = build('c.json', { ...RULES.statuses, open: { ...RULES.statuses.open, Todo: 'Ready for Agent' } }, '--plan', at('own.md'));
  assert.equal(queued.status, 1);
  assert.match(queued.stderr, /"Todo" to Ready for Agent/);
  assert.ok(!existsSync(at('c.json')));
});
