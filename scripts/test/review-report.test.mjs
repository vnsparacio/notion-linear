import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ownerRisks } from '../lib/review-report.mjs';

const HEAD = 'a'.repeat(40);
const OLD = 'b'.repeat(40);
const RISKS = ['- R1: a made-up risk', '- R2: another made-up risk'];
const FINDING = '#### F1: a made-up defect';

const report = ({ outcome = 'needs-owner', commit = HEAD, findings = 'None', risks = RISKS } = {}) => [
  `## Review: ${outcome}`, '', `Commit: ${commit}`, 'Coverage: complete', '',
  '### Earlier findings', '', '- R1 and R2 from the last report: still open', '',
  '### Findings', '', findings, '',
  '### Owner risks', '', ...risks, '',
  '### Suggestions (not blocking)', '', '- R9: not a risk, it is in another section',
].join('\n');
const BOT = { user: { login: 'github-actions[bot]', type: 'Bot' }, author_association: 'NONE' };
const by = (author, body = report()) => ({ ...author, body });
const person = (author_association, login = 'made-up') => ({ user: { login, type: 'User' }, author_association });

const EXPECTED = [{ id: 'R1', text: 'a made-up risk' }, { id: 'R2', text: 'another made-up risk' }];

test('the head report that needs the owner and has no finding gives its risks', () => {
  assert.deepEqual(ownerRisks([by(BOT)], HEAD), EXPECTED);
  assert.deepEqual(ownerRisks([by(BOT, report().replaceAll('\n', '\r\n'))], HEAD), EXPECTED);
  assert.deepEqual(ownerRisks([by(BOT, report({ findings: 'None.' }))], HEAD), EXPECTED);
});

test('only the report of the review job counts', () => {
  const withRole = [
    person('OWNER'), person('MEMBER'), person('COLLABORATOR'), person('OWNER', 'github-actions[bot]'),
    { user: { login: 'other[bot]', type: 'Bot' }, author_association: 'COLLABORATOR' },
  ];
  const outsiders = [
    person('NONE'), person('CONTRIBUTOR'), person('FIRST_TIME_CONTRIBUTOR'), person(undefined),
    person('NONE', 'github-actions'), person('NONE', 'github-actions[bot]'),
    { user: { login: 'other[bot]', type: 'Bot' }, author_association: 'NONE' },
    { user: null, author_association: 'NONE' },
  ];
  for (const author of [...withRole, ...outsiders]) {
    assert.equal(ownerRisks([by(author)], HEAD), null, JSON.stringify(author));
  }
  // An outsider's report is ignored: it cannot replace the review job's.
  for (const author of outsiders) {
    assert.deepEqual(ownerRisks([by(BOT), by(author, report({ outcome: 'blocked' }))], HEAD), EXPECTED);
  }
});

// The owner's account also posts for local agent sessions, so its report never gives the risks.
// It can take them away: a newer report from an account with a role may hold a finding.
test('a newer report from an account with a role withdraws the review job\'s', () => {
  for (const role of ['OWNER', 'MEMBER', 'COLLABORATOR']) {
    for (const body of [report(), report({ outcome: 'blocked', findings: FINDING }), report({ outcome: 'clean' })]) {
      assert.equal(ownerRisks([by(BOT), by(person(role), body)], HEAD), null, role);
    }
    assert.deepEqual(ownerRisks([by(person(role)), by(BOT)], HEAD), EXPECTED, role);
    assert.deepEqual(ownerRisks([by(BOT), by(person(role), 'A later comment that is no report')], HEAD), EXPECTED, role);
  }
});

test('the latest trusted report decides, and only for the head', () => {
  assert.equal(ownerRisks([by(BOT, report({ commit: OLD }))], HEAD), null);
  assert.equal(ownerRisks([by(BOT), by(BOT, report({ commit: OLD }))], HEAD), null);
  assert.equal(ownerRisks([by(BOT), by(BOT, report({ outcome: 'blocked', findings: FINDING }))], HEAD), null);
  assert.equal(ownerRisks([by(BOT), by(BOT, '## Review: something else')], HEAD), null);
  assert.deepEqual(ownerRisks([by(BOT, report({ commit: OLD })), by(BOT)], HEAD), EXPECTED);
  assert.deepEqual(ownerRisks([by(BOT), by(BOT, 'A later comment that is no report')], HEAD), EXPECTED);
});

test('a finding, or another outcome, gives nothing', () => {
  for (const outcome of ['blocked', 'incomplete', 'clean']) {
    assert.equal(ownerRisks([by(BOT, report({ outcome }))], HEAD), null, outcome);
  }
  assert.equal(ownerRisks([by(BOT, report({ findings: FINDING }))], HEAD), null);
  assert.equal(ownerRisks([by(BOT, `${report()}\n${FINDING}`)], HEAD), null);
});

test('a report that is not in the exact form gives nothing', () => {
  const good = report();
  for (const body of [
    good.replace('needs-owner', 'needs-owner, mostly'),
    good.replace(HEAD, HEAD.slice(0, 7)),
    good.replace(HEAD, `${HEAD} (the head when this review started)`),
    good.replace(`Commit: ${HEAD}\n`, ''),
    `${good}\nCommit: ${OLD}`,
    good.replace('### Findings', '### Results'),
    good.replace('### Owner risks', '### Risks'),
    `${good}\n### Findings\n\nNone`,
    `${good}\n### Owner risks\n\n- R3: a made-up risk`,
    report({ findings: '' }),
    report({ findings: '- F1: a defect in another form' }),
    report({ findings: 'None\n\nExcept one' }),
    report({ risks: ['None'] }),
    report({ risks: ['- R1: one', '- R1: the same id'] }),
    report({ risks: ['- R1:'] }),
    report({ risks: ['- R1: one', '- a risk without an id'] }),
  ]) {
    assert.equal(ownerRisks([by(BOT, body)], HEAD), null, body);
  }
});

test('comments that could not be read give nothing', () => {
  for (const comments of [null, undefined, {}, [], [null], [{}], [{ ...BOT, body: null }]]) {
    assert.equal(ownerRisks(comments, HEAD), null);
  }
  assert.equal(ownerRisks([by(BOT)], null), null);
});
