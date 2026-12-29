// Prints how the agent pipeline did over all authorized tickets. The requirements are
// specs/ENG-66/checks.md; the query and the steps are docs/playbooks/insights.md.
//
//   node scripts/insights.mjs <tickets page>...
//
// Each file is one page of the ticket query result, as returned, in order. Pull requests are
// read with `gh`. The report is printed only: nothing is saved or written anywhere else.
//
// Each authorized ticket is counted once, by the first of these that holds:
//   merged                its pull request is merged, whatever `Status` says, In Review included
//   canceled              `Status` is Canceled or Duplicate
//   done without a merge  `Status` is Done
//   open                  anything else
// Canceled tickets aside, a `PR` that is not a pull request of this repository counts only
// under "Not recorded": whether it merged cannot be read.
import { execFile } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

import { ACTORS, KINDS, parse } from './activity.mjs';

// The most pull requests one read asks for. A list this long may have left some out.
export const PULL_LIMIT = 10000;
const INCOMPLETE = 'The ticket list is incomplete. No report.';
const UNREAD = 'GitHub could not be read. No report.';
const COLUMNS = ['id', 'authorized', 'status', 'route', 'runner', 'type', 'project', 'attempts', 'pr', 'activity'];
const HOUR = 3600000;

/** The rows of the query's pages, or a throw unless they are certainly all of them. */
export function ticketsFrom(pages) {
  const rows = [];
  let last = 0;
  pages.forEach((page, index) => {
    const more = index < pages.length - 1;
    if (!Array.isArray(page?.results) || page.has_more !== more) throw new Error(INCOMPLETE);
    for (const row of page.results) {
      // The query sorts by id, so an id that does not grow means pages out of order or repeated.
      if (!COLUMNS.every((name) => name in row) || !(Number(row.id) > last)) throw new Error(INCOMPLETE);
      last = Number(row.id);
      rows.push(row);
    }
  });
  if (pages.length === 0) throw new Error(INCOMPLETE);
  return rows;
}

export function pullsFrom(output) {
  const pulls = JSON.parse(output);
  if (!Array.isArray(pulls) || pulls.length >= PULL_LIMIT) throw new Error(UNREAD);
  return pulls;
}

// When the owner authorized the ticket, from the first `gate` line that says yes. Null if the
// history cannot say: no such line, one that only says when it was noticed, older lines
// removed, or a line that does not fit the form.
function authorizedAt(activity) {
  let first = null;
  for (const { text } of parse(activity ?? '')) {
    const [time, actor, kind, ...rest] = text.split(' | ');
    const at = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}Z$/.test(time) ? Date.parse(time) : NaN;
    // This also refuses the line that says older ones were removed.
    if (Number.isNaN(at) || !ACTORS.includes(actor) || !KINDS.includes(kind) || rest.length !== 1) return null;
    if (first === null && kind === 'gate' && rest[0].startsWith('Authorized: yes')) {
      first = { at, noticed: /\bnoticed\b/.test(rest[0]) };
    }
  }
  return first && !first.noticed ? first.at : null;
}

function read(ticket, pulls) {
  const pull = pulls.get(ticket.pr);
  const unreadPr = Boolean(ticket.pr) && !pull;
  let state = 'open';
  if (pull?.mergedAt) state = 'merged';
  else if (ticket.status === 'Canceled' || ticket.status === 'Duplicate') state = 'canceled';
  else if (unreadPr) state = 'unread';
  else if (ticket.status === 'Done') state = 'unmerged';
  const out = { ...ticket, state };
  if (state !== 'merged') return out;
  const merged = Date.parse(pull.mergedAt);
  const authorized = authorizedAt(ticket.activity);
  const attempts = Number(ticket.attempts);
  return {
    ...out,
    merged,
    openHours: (merged - Date.parse(pull.createdAt)) / HOUR,
    // A line later than the merge is not when the ticket was authorized.
    authorizedHours: authorized === null || authorized > merged ? null : (merged - authorized) / HOUR,
    rounds: Number.isInteger(attempts) && attempts >= 1 ? Math.min(attempts - 1, 3) : null,
  };
}

function monday(time) {
  const date = new Date(time);
  date.setUTCDate(date.getUTCDate() - ((date.getUTCDay() + 6) % 7));
  return date.toISOString().slice(0, 10);
}

// "1.2h, 6.0h (9)": median, longest and the number of tickets they rest on.
function duration(hours, of) {
  const known = hours.filter((each) => each !== null).sort((a, b) => a - b);
  const total = of === undefined ? '' : ` of ${of}`;
  if (known.length === 0) return of ? `none (0${total})` : 'none';
  const middle = (known[Math.floor((known.length - 1) / 2)] + known[Math.ceil((known.length - 1) / 2)]) / 2;
  return `${middle.toFixed(1)}h, ${known.at(-1).toFixed(1)}h (${known.length}${total})`;
}

function figures(label, tickets) {
  const merged = tickets.filter((each) => each.state === 'merged');
  const rounds = [0, 1, 2, 3].map((n) => merged.filter((each) => each.rounds === n).length);
  return [
    label,
    String(merged.length),
    duration(merged.map((each) => each.openHours)),
    duration(merged.map((each) => each.authorizedHours), merged.length),
    merged.some((each) => each.rounds !== null) ? rounds.join(' / ') : 'none',
  ];
}

// One row for each value, most tickets first. `always: false` leaves out a split of one value.
function split(tickets, name, always) {
  const groups = Map.groupBy(tickets, (each) => each[name] || '(none)');
  if (!always && groups.size < 2) return [];
  return [...groups]
    .sort(([a, x], [b, y]) => y.length - x.length || a.localeCompare(b))
    .map(([value, group]) => figures(`${name} ${value}`, group));
}

function table(rows) {
  const widths = rows[0].map((_, i) => Math.max(...rows.map((row) => row[i].length)));
  return rows.map((row) => row.map((cell, i) => cell.padEnd(widths[i])).join('   ').trimEnd());
}

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** Pure. `rows` are the query's rows, `pulls` is `gh pr list` output. Returns the report. */
export function report(rows, pulls, now) {
  const byUrl = new Map(pulls.map((pull) => [pull.url, pull]));
  const tickets = rows.filter((row) => row.authorized === '__YES__').map((row) => read(row, byUrl));
  const count = (state) => tickets.filter((each) => each.state === state).length;
  const merged = tickets.filter((each) => each.state === 'merged');
  const weeks = Map.groupBy(merged.map((each) => each.merged).sort((a, b) => a - b), monday);
  const missing = [
    ['authorized time', merged.filter((each) => each.authorizedHours === null).length, 'merged ticket'],
    ['fix rounds', merged.filter((each) => each.rounds === null).length, 'merged ticket'],
    ['pull request', count('unread'), 'ticket'],
  ].filter(([, n]) => n > 0).map(([what, n, word]) => `${what} on ${plural(n, word)}`);
  return [
    `Pipeline, all authorized tickets, read ${now.toISOString().slice(0, 16).replace('T', ' ')} UTC`,
    `Tickets: ${tickets.length}. Merged ${merged.length}, canceled ${count('canceled')}, ` +
      `open ${count('open')}, done without a merge ${count('unmerged')}.`,
    `Merged by week (from Monday, UTC): ${[...weeks].map(([week, each]) => `${week}: ${each.length}`).join(', ') || 'none'}`,
    '',
    ...table([
      ['', 'merged', 'PR open to merged', 'authorized to merged', 'fix rounds 0 / 1 / 2 / 3+'],
      ['', '', 'median, longest', 'median, longest', ''],
      figures('all', tickets),
      ...split(tickets, 'route', true),
      ...split(tickets, 'type', true),
      ...split(tickets, 'runner', false),
      ...split(tickets, 'project', false),
    ]),
    ...(missing.length ? ['', `Not recorded: ${missing.join('; ')}.`] : []),
  ].join('\n');
}

// Replaces any error with the one line the owner is to read, and keeps the cause under it.
async function orFail(message, step) {
  try {
    return await step();
  } catch (error) {
    throw new Error(message, { cause: error });
  }
}

async function main(files) {
  const rows = await orFail(INCOMPLETE, () =>
    ticketsFrom(files.map((file) => JSON.parse(readFileSync(file, 'utf8')))));
  const pulls = await orFail(UNREAD, async () => {
    const args = ['pr', 'list', '--state', 'all', '--limit', String(PULL_LIMIT), '--json', 'url,createdAt,mergedAt'];
    return pullsFrom((await promisify(execFile)('gh', args, { maxBuffer: 32 * 1024 * 1024 })).stdout);
  });
  console.log(report(rows, pulls, new Date()));
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  main(process.argv.slice(2)).catch((error) => {
    console.error(error.message);
    if (error.cause && error.cause.message !== error.message) console.error(error.cause.message);
    process.exit(1);
  });
}
