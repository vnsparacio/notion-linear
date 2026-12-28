#!/usr/bin/env node
// One status line per pull request, for the dispatcher. Reads GitHub through `gh`;
// tracker facts are passed in, so it never talks to a tracker.
//
//   node scripts/pr-status.mjs [--pr <n>] [--json] [--tracker <file>]
//
// Tracker facts come from the file, or from piped stdin, as JSON keyed by ticket id:
//   {"ENG-12": {"fixes": {"used": 1}, "writerActive": false, "transfer": false}}
import { execFile } from 'node:child_process';
import { fstatSync, readFileSync } from 'node:fs';
import { text } from 'node:stream/consumers';
import { parseArgs, promisify } from 'node:util';
import { collect } from './lib/pr-evidence.mjs';
import { decide } from './lib/pr-decision.mjs';
import { classify } from './lib/risk.mjs';

const FIX_CAP = 2;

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
const isValidFacts = (facts) => isObject(facts)
  && optional(facts.writerActive, isFlag)
  && optional(facts.transfer, isFlag)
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

async function status(number, tracker) {
  const [collected, risk] = await Promise.all([collect(number), riskOf(number)]);
  const evidence = withFacts(collected, tracker[collected.ticket]);
  return { ...evidence, risk, ...decide(evidence) };
}

function formatStatus({ ticket, pr, head, ci, fixes, risk, next, reason }) {
  const line = `PR #${pr} head=${head?.slice(0, 7) ?? 'unknown'} ci=${ci.state} `
    + `fixes=${fixes.used}/${fixes.cap} risk=${risk.class} next=${next} reason=${reason}`;
  return ticket ? `${ticket} ${line}` : line;
}

async function openPullRequests() {
  const listed = JSON.parse(await gh(['pr', 'list', '--state', 'open', '--limit', '1000', '--json', 'number']));
  return listed.map((pr) => pr.number).sort((a, b) => a - b);
}

async function main() {
  const { values } = parseArgs({
    options: { pr: { type: 'string' }, json: { type: 'boolean' }, tracker: { type: 'string' } },
  });
  if (values.pr !== undefined && !/^[1-9]\d*$/.test(values.pr)) {
    throw new Error('--pr takes a pull request number');
  }
  const tracker = parseTracker(
    values.tracker === undefined ? await readStdin() : readFileSync(values.tracker, 'utf8'),
  );

  const numbers = values.pr === undefined ? await openPullRequests() : [Number(values.pr)];
  const rows = [];
  for (const number of numbers) rows.push(await status(number, tracker));

  if (values.json) console.log(JSON.stringify(rows, null, 2));
  else for (const row of rows) console.log(formatStatus(row));
}

try {
  await main();
} catch (error) {
  console.error(`pr-status: ${error.message.split('\n')[0]}`);
  process.exitCode = 1;
}
