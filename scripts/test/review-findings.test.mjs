// What the two readers of a review report count as a finding (specs/ENG-20, F3 to F10).
// "The query" is the --jq filter of step 3 of the dispatch skill, read from that file and run
// with jq on a made-up pull request. "The script" is ownerRisks on the same report.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { ownerRisks } from '../lib/review-report.mjs';

const skill = readFileSync(new URL('../../.claude/skills/dispatch/SKILL.md', import.meta.url), 'utf8');
const QUERY = /gh pr view <n> --json body,comments --jq '([^']+)'/.exec(skill)[1];

const HEAD = 'a'.repeat(40);
const RISK = [{ id: 'R1', text: 'a made-up risk' }];

const report = ({ findings = ['None'], extra = {} } = {}) => [
  '## Review: needs-owner', '', `Commit: ${HEAD}`, '',
  '### Coverage', '', ...(extra.coverage ?? []), '',
  '### Earlier findings', '', ...(extra.earlier ?? []), '',
  '### Findings', '', ...findings, '',
  '### Owner risks', '', '- R1: a made-up risk', ...(extra.risks ?? []), '',
  '### Suggestions (not blocking)', '', ...(extra.suggestions ?? ['None']),
].join('\n');

function query(body) {
  const input = JSON.stringify({
    body: '',
    comments: [{ author: { login: 'github-actions' }, authorAssociation: 'NONE', body }],
  });
  const out = execFileSync('jq', ['-r', QUERY], { input, encoding: 'utf8' });
  return out.split('\n').filter((line) => line.startsWith('finding: ')).map((line) => line.slice(9));
}
const script = (body) => ownerRisks([{
  user: { login: 'github-actions[bot]', type: 'Bot' }, author_association: 'NONE', body,
}], HEAD);

// Both readers on one report: what the query yields, and that the script gives no risk.
function counted(body, names) {
  assert.deepEqual(query(body), names, body);
  assert.equal(script(body), null, body);
}
function none(body, risks = RISK) {
  assert.deepEqual(query(body), [], body);
  assert.deepEqual(script(body), risks, body);
}

test('F3: a finding labelled RF is found', () => {
  counted(report({ findings: ['#### RF1: a defect', '', '- Location: made-up'] }), ['RF1: a defect']);
});

test('F4: a finding with any other label is found', () => {
  counted(report({ findings: ['#### X-1: a defect'] }), ['X-1: a defect']);
});

test('F5: only Owner risks or Suggestions ends the Findings section', () => {
  for (const hashes of ['###', '##']) {
    counted(report({ findings: ['None', '', `${hashes} RF1: a defect`] }), ['RF1: a defect']);
  }
});

test('F6: a finding that is not a heading is one unnamed finding', () => {
  for (const line of ['- RF1: a defect', '**RF1**: a defect']) {
    counted(report({ findings: [line] }), ['unlabelled finding']);
  }
});

test('F7: an older report labelled F is still found', () => {
  counted(report({ findings: ['#### F1: a defect'] }), ['F1: a defect']);
});

test('F8: a missing, empty or repeated Findings section is a finding', () => {
  const missing = report().replace('### Findings\n\nNone\n', '');
  assert.ok(!missing.includes('### Findings'));
  counted(missing, ['unlabelled finding']);
  counted(report({ findings: [''] }), ['unlabelled finding']);
  counted(`${report()}\n### Findings\n\nNone`, ['unlabelled finding']);
});

test('F9: line endings and trailing spaces change nothing', () => {
  for (const word of ['None', 'None.']) {
    const padded = report({ findings: [word] }).split('\n').map((line) => `${line}  `);
    for (const body of [padded.join('\n'), padded.join('\r\n'), report({ findings: [word] }).replaceAll('\n', '\r\n')]) {
      none(body);
    }
  }
});

// The characters the script trims, which are the ones JavaScript calls white space, and some
// that look like space and are not among them. Both readers must agree on every one.
const SPACES = [0x09, 0x0b, 0x0c, 0x0d, 0x20, 0xa0, 0x1680, 0x2000, 0x2001, 0x2002, 0x2003, 0x2004,
  0x2005, 0x2006, 0x2007, 0x2008, 0x2009, 0x200a, 0x2028, 0x2029, 0x202f, 0x205f, 0x3000, 0xfeff];
const NOT_SPACES = [0x1c, 0x1f, 0x85, 0x180e, 0x200b, 0x2060];

test('F9: a no-break space is a trailing space', () => {
  for (const word of ['None', 'None.']) none(report({ findings: [`${word}\u00a0`] }));
});

test('F9: both readers trim the same characters', () => {
  for (const code of SPACES) none(report({ findings: [`None${String.fromCharCode(code)}`] }));
  for (const code of NOT_SPACES) {
    counted(report({ findings: [`None${String.fromCharCode(code)}`] }), ['unlabelled finding']);
  }
});

test('F10: a mention of a label outside Findings is not a finding', () => {
  none(report({
    extra: {
      coverage: ['| Requirement | Result |', '| --- | --- |', '| F3 | RF1 passed |'],
      earlier: ['- F3 and RF1 from the last report: fixed'],
      suggestions: ['- mention F3 and RF1 here', '', '| F3 | RF1 |'],
    },
  }));
  none(report({ extra: { risks: ['- R2: F3 and RF1 need a run'] } }), [...RISK, { id: 'R2', text: 'F3 and RF1 need a run' }]);
});

// "What a reader counts": a finding heading outside the section is counted too.
test('a finding heading outside the Findings section is found', () => {
  counted(report({ extra: { earlier: ['#### RF2: another defect'] } }), ['RF2: another defect']);
  counted(`${report()}\n\n#### F1: a late defect`, ['F1: a late defect']);
});

// The words after "None." on its line make it more than "None.".
test('None followed by a sentence on the same line is a finding', () => {
  counted(report({ findings: ['None. A made-up remark.'] }), ['unlabelled finding']);
});
