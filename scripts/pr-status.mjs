#!/usr/bin/env node
// One status line per pull request, for the dispatcher. Reads GitHub through `gh`;
// tracker facts are passed in, so it never talks to a tracker.
//
//   node scripts/pr-status.mjs [--pr <n>] [--json | --pr-status] [--tracker <file>]
//
// `--pr-status` adds a second line after each pull request's line: the value of the ticket's
// `PR status` property, already in the inline code it is written as. Copy it as it is.
//
// `--json` also has `move`: which ticket the pull request may move, as
// {"ticket": "ENG-12", "refused": null, "pulls": []}. `ticket` is null when it may move none,
// and `refused` says why: fork, origin-unknown, no-ticket, ids-differ, nl-ticket, not-open,
// several-open (`pulls` has their numbers), open-list-unreadable or unreadable. It is narrower
// than the ticket on the line, which stays as it was.
//
// Tracker facts come from the file, or from piped stdin, as JSON keyed by ticket id:
//   {"ENG-12": {"fixes": {"used": 1}, "writerActive": false, "transfer": false,
//     "findings": ["F2"], "pr": "<the URL in the ticket's PR property, if any>",
//     "spec": {"pin": "<full commit id>", "requirements": ["F1", "F2"], "changed": false,
//       "coverage": [{"id": "F1", "check": "<test>", "result": "passed", "commit": "<full commit id>"}],
//       "owners": {"F1": "worker", "F2": "worker, reviewer"}}}}
// `owners` is the Owner cell of each pinned id. The reviewer's own results are not passed in:
// they are read from the review report on the pull request.
// `changed` is whether the spec on main differs from the pin. `findings` are confirmed review
// findings still open. A ticket that needs no spec says so: "spec": {"required": false}.
// Without either, the spec counts as missing and the pull request is held.
//
// `reason` is one exact word for a decision that stands. When the review policy changes `next`,
// it is every policy reason, joined with "; ". A fix for a finding reads "finding: F2" and may
// have no unresolved thread. --json has the same reasons as a list. "owner-decision: R1" is a
// finished change whose review left only risks to decide; `ownerRisks` in --json has their text.
import { execFile } from 'node:child_process';
import { fstatSync, readFileSync } from 'node:fs';
import { text } from 'node:stream/consumers';
import { parseArgs, promisify } from 'node:util';
import { collect } from './lib/pr-evidence.mjs';
import { decide } from './lib/pr-decision.mjs';
import { LIST_FIELDS, LIST_LIMIT, mayMove } from './lib/pr-match.mjs';
import { OWNER_DECISION, applyPolicy } from './lib/review-policy.mjs';
import { ownerRisks, reviewerPasses } from './lib/review-report.mjs';
import { classify } from './lib/risk.mjs';

const FIX_CAP = 2;
// The most characters the `PR status` value may have, its backticks included.
const VALUE_LIMIT = 1500;

const gh = async (args) =>
  (await promisify(execFile)('gh', args, { maxBuffer: 32 * 1024 * 1024 })).stdout;

// Some shells, agents' included, leave a socket or a pipe on stdin that never closes.
const SILENT_STDIN_MS = 2000;

// A redirect is read to the end. A pipe or socket may not go quiet for long before it ends.
// Only a socket that never said anything is taken as "no facts": the run goes on without them.
// A pipe was put there to carry something, so dropping it could repeat a spent repair round.
function readStdin() {
  if (process.stdin.isTTY) return '';
  const stat = fstatSync(0);
  if (stat.isFile()) return text(process.stdin);
  if (!stat.isFIFO() && !stat.isSocket()) return '';
  return new Promise((resolve, reject) => {
    let source = '';
    let timer;
    const giveUp = () => {
      process.stdin.destroy();
      if (source === '' && stat.isSocket()) {
        console.error('pr-status: stdin stayed open and silent, continuing without tracker facts');
        resolve('');
      } else {
        reject(new Error('stdin stayed open without ending; pass --tracker <file> or close stdin'));
      }
    };
    const wait = () => {
      clearTimeout(timer);
      timer = setTimeout(giveUp, SILENT_STDIN_MS);
    };
    wait();
    process.stdin
      .setEncoding('utf8')
      .on('data', (chunk) => { wait(); source += chunk; })
      .on('end', () => { clearTimeout(timer); resolve(source); })
      .on('error', reject);
  });
}

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

// A fact may be left out. One that is present must have the right type: null is not "left out".
const optional = (value, valid) => value === undefined || valid(value);
const isCount = (n) => Number.isInteger(n) && n >= 0;
const isFlag = (f) => typeof f === 'boolean';
const isString = (s) => typeof s === 'string';
const isListOf = (valid) => (list) => Array.isArray(list) && list.every(valid);
// Types only. A part that is left out, or a pin that is no commit id, is for the policy to report.
const isValidSpec = (spec) => isObject(spec)
  && optional(spec.required, isFlag)
  && optional(spec.pin, isString)
  && optional(spec.requirements, isListOf(isString))
  && optional(spec.changed, isFlag)
  && optional(spec.coverage, isListOf((entry) => isObject(entry)
    && ['id', 'check', 'result', 'commit'].every((key) => optional(entry[key], isString))))
  && optional(spec.owners, (owners) => isObject(owners) && Object.values(owners).every(isString));
const isValidFacts = (facts) => isObject(facts)
  && optional(facts.writerActive, isFlag)
  && optional(facts.transfer, isFlag)
  && optional(facts.pr, isString)
  && optional(facts.findings, isListOf(isString))
  && optional(facts.spec, isValidSpec)
  && optional(facts.fixes, (fixes) => isObject(fixes)
    && optional(fixes.used, isCount)
    && optional(fixes.cap, isCount));

// Bad facts stop the run: ignoring them could hand out a repair round that was already spent.
function parseTracker(source) {
  if (source.trim() === '') return {};
  const tracker = JSON.parse(source);
  if (!isObject(tracker)) throw new Error('tracker facts must be an object keyed by ticket id');
  for (const [id, facts] of Object.entries(tracker)) {
    if (!isValidFacts(facts)) throw new Error(`invalid tracker facts for ${id}`);
  }
  return Object.fromEntries(Object.entries(tracker).map(([id, facts]) => [id.toUpperCase(), facts]));
}

// Tracker facts can lower the repair cap, never raise it.
function withFacts(evidence, facts = {}) {
  return {
    ...evidence,
    writerActive: facts.writerActive ?? false,
    transfer: facts.transfer ?? false,
    findings: facts.findings ?? [],
    fixes: { used: facts.fixes?.used ?? 0, cap: Math.min(facts.fixes?.cap ?? FIX_CAP, FIX_CAP) },
  };
}

const UNKNOWN_RISK = { class: 'unknown', reasons: [] };

async function riskOf(number) {
  try {
    const [view, pages] = await Promise.all([
      gh(['pr', 'view', String(number), '--json', 'changedFiles']),
      gh(['api', `repos/{owner}/{repo}/pulls/${number}/files`, '--paginate', '--slurp']),
    ]);
    const files = JSON.parse(pages).flat();
    const risk = classify(files.map((file) => ({
      path: file.filename,
      previousPath: file.previous_filename,
      status: file.status,
      patch: file.patch ?? null,
    })));
    // GitHub stops listing files at a limit; what was left out could be anything.
    const complete = files.length === JSON.parse(view).changedFiles;
    return complete || risk.class === 'needs-owner' ? risk : UNKNOWN_RISK;
  } catch {
    return UNKNOWN_RISK;
  }
}

// Comments that cannot be read leave the line as it is without a report.
async function commentsOf(number) {
  try {
    return JSON.parse(await gh(['api', `repos/{owner}/{repo}/issues/${number}/comments`, '--paginate', '--slurp'])).flat();
  } catch {
    return null;
  }
}

// What cannot be read is null, and null never moves a ticket.
const readJson = async (args) => {
  try {
    return JSON.parse(await gh(args));
  } catch {
    return null;
  }
};

const listOpen = async (fields) =>
  JSON.parse(await gh(['pr', 'list', '--state', 'open', '--limit', String(LIST_LIMIT), '--json', fields]));

async function moveOf(number, openList, tracker, ticket) {
  const pr = await readJson(['pr', 'view', String(number), '--json', `${LIST_FIELDS},state,url`]);
  // A ticket it may move is always the one on its line, so those are the facts to use.
  return mayMove(pr, openList, tracker[ticket]?.pr);
}

async function status(number, tracker) {
  const [collected, risk, comments] = await Promise.all([collect(number), riskOf(number), commentsOf(number)]);
  const facts = tracker[collected.ticket];
  const evidence = {
    ...withFacts(collected, facts),
    ownerRisks: ownerRisks(comments, collected.head),
    reviewerPassed: reviewerPasses(comments, collected.head),
  };
  const decision = decide(evidence);
  const { next, policy, reasons } = applyPolicy(evidence, decision, risk, facts?.spec);
  // The dispatcher matches on the reason of a decision that stands, so that one is printed alone.
  const stands = next === decision.next && decision.reason !== OWNER_DECISION;
  const reason = stands ? decision.reason : reasons.join('; ');
  return { ...evidence, spec: facts?.spec ?? null, risk, next, reason, policy, reasons };
}

function formatStatus({ ticket, pr, head, ci, fixes, risk, policy, next, reason }) {
  const line = `PR #${pr} head=${head?.slice(0, 7) ?? 'unknown'} ci=${ci.state} `
    + `fixes=${fixes.used}/${fixes.cap} risk=${risk.class} policy=${policy} next=${next} reason=${reason}`;
  return ticket ? `${ticket} ${line}` : line;
}

// Inside inline code Notion keeps `_` and `*` and makes no link, but a backtick would end it.
// The escape is the one `show` uses, so a quoted path still reads back as JSON.
const code = (text) => `\`${text.replaceAll('`', '\\u0060')}\``;

// The `PR status` value. Too long, it loses whole reasons from the end and says how many.
function formatValue({ pr, head, ci, review, threads, fixes, risk, policy, next, reason, reasons }, checked) {
  const start = `PR #${pr} head=${head?.slice(0, 7) ?? 'unknown'} checked=${checked} ci=${ci.state} `
    + `review=${review.state} threads=${threads.unresolved} fixes=${fixes.used}/${fixes.cap} `
    + `risk=${risk.class} policy=${policy} next=${next} reason=`;
  const full = code(start + reason);
  if (full.length <= VALUE_LIMIT) return full;
  // `reason` is one reason that stands, or all of them joined. A path may hold "; " itself.
  const parts = reason === reasons.join('; ') ? reasons : [reason];
  const cut = (kept) => code(`${start}${parts.slice(0, kept).join('; ')}; +${parts.length - kept} more`);
  let kept = parts.length - 1;
  while (kept > 0 && cut(kept).length > VALUE_LIMIT) kept -= 1;
  return cut(kept);
}

async function main() {
  const { values } = parseArgs({
    options: {
      pr: { type: 'string' },
      json: { type: 'boolean' },
      'pr-status': { type: 'boolean' },
      tracker: { type: 'string' },
    },
  });
  if (values.json && values['pr-status']) throw new Error('--json and --pr-status cannot be combined');
  if (values.pr !== undefined && !/^[1-9]\d*$/.test(values.pr)) {
    throw new Error('--pr takes a pull request number');
  }
  const tracker = parseTracker(
    values.tracker === undefined ? await readStdin() : readFileSync(values.tracker, 'utf8'),
  );

  // With --pr the list serves only `move`, so failing to read it must not stop the run.
  let openList = null;
  if (values.pr === undefined) openList = await listOpen(LIST_FIELDS);
  else if (values.json) openList = await listOpen(LIST_FIELDS).catch(() => null);
  const numbers = values.pr === undefined
    ? openList.map((pr) => pr.number).sort((a, b) => a - b)
    : [Number(values.pr)];
  const rows = [];
  const checked = [];
  for (const number of numbers) {
    // When GitHub was read, to the minute: the start of the read, so it is never too new.
    checked.push(`${new Date().toISOString().slice(0, 16)}Z`);
    const row = await status(number, tracker);
    // Only --json prints it, so the lines cost no extra read.
    rows.push(values.json ? { ...row, move: await moveOf(number, openList, tracker, row.ticket) } : row);
  }

  if (values.json) console.log(JSON.stringify(rows, null, 2));
  else {
    for (const [i, row] of rows.entries()) {
      console.log(formatStatus(row));
      if (values['pr-status']) console.log(formatValue(row, checked[i]));
    }
  }
}

try {
  await main();
} catch (error) {
  console.error(`pr-status: ${error.message.split('\n')[0]}`);
  process.exitCode = 1;
}
