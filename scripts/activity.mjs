// Composes the `Activity` property of a ticket: its history, one line per event.
// The form is defined in docs/schema.md.
//
//   node scripts/activity.mjs < input.json
//
// input: { "value": <Activity as read in rows mode, "" if empty>,
//          "events": [{ time, actor, kind, text }],
//          "history": <what notion-get-version-changes returned for the ticket>,
//          "row": { Authorized, Runner, Route } }
// `events`, `history` and `row` are optional. Prints the new value; copy it as printed.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ACTORS = ['owner account', 'connector', 'claude', 'codex', 'dispatcher', 'GitHub', 'unknown'];
export const KINDS = ['gate', 'status', 'run', 'checks', 'pr', 'comment'];
const MAX_EVENTS = 100;
const MAX_LENGTH = 200;
const NOTICE = /^(\d+) older lines? removed$/;

function toMinute(time) {
  // Without a zone, Date would read the time as local.
  const zoned = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/;
  const date = new Date(zoned.test(time) ? time : NaN);
  if (Number.isNaN(date.getTime())) throw new Error(`time must be ISO 8601 with a zone: ${time}`);
  return `${date.toISOString().slice(0, 16)}Z`;
}

// A backtick would end the code span, `|` would start a field, and `<` could
// read back from Notion as the `<br />` that separates two lines. The connector
// turns `&lt;` into `<`, so it counts as one.
function clean(text) {
  return String(text ?? '')
    .replace(/[\s\p{Cc}\u2028\u2029]+/gu, ' ')
    .replaceAll('`', "'")
    .replaceAll('|', '/')
    .replace(/<|&lt;/gi, '‹')
    .trim();
}

function formatLine({ time, actor, kind, text }) {
  if (!ACTORS.includes(actor)) throw new Error(`actor must be one of ${ACTORS.join(', ')}: ${actor}`);
  if (!KINDS.includes(kind)) throw new Error(`kind must be one of ${KINDS.join(', ')}: ${kind}`);
  const body = clean(text);
  if (!body) throw new Error('an event needs a text');
  const line = [...`${toMinute(time)} | ${actor} | ${kind} | ${body}`];
  return line.length > MAX_LENGTH ? `${line.slice(0, MAX_LENGTH - 1).join('')}…` : line.join('');
}

// Rows mode returns code as <code> tags and line breaks as <br />.
export function parse(value) {
  return value
    .split(/<br\s*\/?>|\r?\n/)
    .filter((part) => part.trim())
    .map((part) => {
      const code = part.match(/^<code>(.*)<\/code>$/) ?? part.match(/^(`+)(.*)\1$/);
      return code ? { text: code.at(-1), code: true } : { text: part, code: false };
    });
}

function write({ text, code }) {
  if (!code) return text;
  const fence = text.includes('`') ? '``' : '`';
  return `${fence}${text}${fence}`;
}

export function compose(value, events) {
  let lines = parse(value);
  const notice = lines[0]?.text.match(NOTICE);
  if (notice) lines = lines.slice(1);
  lines.push(...events.map((event) => ({ text: formatLine(event), code: true })));
  const dropped = Math.max(0, lines.length - MAX_EVENTS);
  const removed = Number(notice?.[1] ?? 0) + dropped;
  lines = lines.slice(dropped);
  if (removed) {
    lines.unshift({ text: `${removed} older ${removed === 1 ? 'line' : 'lines'} removed`, code: true });
  }
  return lines.map(write).join('\n');
}

function actorOfContributor({ author, source, source_name: name }) {
  if (source === 'mcp') return 'connector';
  if (!source && !author && name?.startsWith('GitHub')) return 'GitHub';
  if (!source && !name && author?.startsWith('user://')) return 'owner account';
  return 'unknown';
}

// History gives the net change between two moments, not the steps in between.
export function historyEvents(history, row = {}) {
  const events = [];
  const changes = [...history.changes].sort(
    (a, b) => Date.parse(a.last_edit_time) - Date.parse(b.last_edit_time),
  );
  for (const change of changes) {
    const { type, before, after } = change;
    if (type !== 'properties' || !before || !after) continue;
    const changed = (name) => name in after && before[name] !== after[name];
    const actors = new Set(change.contributors.map(actorOfContributor));
    const base = {
      time: change.last_edit_time,
      actor: actors.size === 1 ? [...actors][0] : 'unknown',
    };
    if (['Authorized', 'Runner', 'Route'].some(changed)) {
      const gate = { ...row, ...after };
      for (const name of ['Authorized', 'Runner', 'Route']) {
        if (!(name in gate)) throw new Error(`row.${name} is needed for the gate line`);
      }
      const ticked = gate.Authorized === '__YES__' || gate.Authorized === true;
      events.push({
        ...base,
        kind: 'gate',
        text: `Authorized: ${ticked ? 'yes' : 'no'}, ${gate.Runner || 'none'} / ${gate.Route || 'none'}`,
      });
    }
    if (changed('Status')) {
      events.push({ ...base, kind: 'status', text: `${before.Status || 'none'} > ${after.Status || 'none'}` });
    }
  }
  return events;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  try {
    const { value, events = [], history, row } = JSON.parse(readFileSync(0, 'utf8'));
    // Without the current value the output would replace the whole timeline.
    if (typeof value !== 'string') throw new Error('value is needed: "" if Activity is empty');
    const found = history ? historyEvents(history, row) : [];
    console.log(compose(value, [...found, ...events]));
  } catch (error) {
    console.error(`activity: ${error.message}`);
    process.exit(1);
  }
}
