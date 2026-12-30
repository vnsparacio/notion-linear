// Turns tickets and projects as read from Linear into the record that the
// migration writes from. The rules are in docs/migration-plan.md. A value with
// no rule throws, so nothing is dropped in silence.
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { parseBlocks } from './body.mjs';
import { isEmpty } from './source.mjs';

export const HISTORY = 'Linear history';
export const FROM_LINEAR = 'From Linear';
export const WORKPAD = 'Workpad';

// Linear's own two lists. Names that a team gave, such as a status or a label,
// come from the config.
const CLOSED = ['completed', 'canceled', 'duplicate'];
const OPEN = ['triage', 'backlog', 'unstarted', 'started'];
const PRIORITIES = ['Urgent', 'High', 'Medium', 'Low'];
const FROM_LABELS = ['Type', 'Source', 'Workstream'];
const TICKET_FIELDS = [
  'identifier', 'team', 'title', 'description', 'status', 'statusType', 'priority', 'labels', 'createdAt', 'closedAt', 'updatedAt',
  'project', 'milestone', 'parent', 'blockedBy', 'related', 'duplicateOf', 'pullRequests', 'links', 'history', 'comments',
  'assignee', 'creator', 'otherRelations', 'ends',
];
const PROJECT_FIELDS = ['name', 'team', 'status', 'priority', 'lead', 'targetDate', 'shortDescription', 'description', 'links', 'milestones', 'updates'];
const FILE = /https:\/\/uploads\.linear\.app\/[^\s<>()"'\\\]]+/g;
const PULL_LABEL = /^([\w.-]+\/[\w.-]+)#(\d+)$/;
const PULL_URL = /^https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/pull\/\d+$/;
const IDENTIFIER = /^[A-Z][A-Z0-9]*-\d+$/;

// --- text --------------------------------------------------------------

const EXTENSIONS = 'md|markdown|txt|json|jsonl|ya?ml|toml|lock|csv|sql|html?|css|scss|m?jsx?|cjs|m?tsx?|py|rb|rs|go|java|kt|swift|c|h|cpp|sh|bash|zsh|env|plist|xcconfig|png|jpe?g|gif|svg|pdf|zip|app|log';
const HOSTS = 'com|org|net|io|dev|app|ai|co|sh|me|so|xyz|gg|us|uk|de';
// What Notion would turn into a link or into bold, tried in this order.
const PROTECT = [
  ['code', /^(`+)(?!`)[\s\S]*?(?<!`)\1(?!`)/],
  ['link', /^!?\[(?:\\.|[^\]\\])*\]\((?:\\.|[^)\\])*\)/],
  ['link', /^<https?:\/\/[^\s<>]+>/],
  ['link', /^https?:\/\/[^\s<>]+/],
  ['email', /^[\w.+-]+@[\w-]+(?:\.[\w-]+)+/],
  ['dunder', /^(?:__|\\_\\_)([A-Za-z0-9]+(?:(?:_|\\_)[A-Za-z0-9]+)*)(?:__|\\_\\_)(?![A-Za-z0-9_])/],
  ['bold', /^__(?=\S)((?:\\.|[^\\\n])*?\S)__(?![A-Za-z0-9_])/],
  ['name', new RegExp(String.raw`^[\w~.@-]*(?:(?:\\_|[/\w.@-])*(?:\\_|[\w@-]))?\.(?:${EXTENSIONS})(?![\w/-]|\.\w)`)],
  ['host', new RegExp(String.raw`^(?:www\.[\w-]+(?:\.[\w-]+)+|[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:${HOSTS}))(?![\w-]|\.\w)(?:/[^\s<>()]*[\w/])?`, 'i')],
];
const JS_NAME = /^(?:node|next|vue|react|express|three|d3|nuxt)\.js$/i;

function span(text) {
  const ticks = '`'.repeat(1 + Math.max(0, ...[...text.matchAll(/`+/g)].map(([run]) => run.length)));
  const pad = text.startsWith('`') || text.endsWith('`') ? ' ' : '';
  return ticks + pad + text + pad + ticks;
}

// A tag of Linear, as opposed to words in angle brackets: it has attributes, or
// it is closed somewhere.
const TAG = /^<([a-z][\w-]*)((?:\s+[\w-]+="[^"]*")*)\s*(\/?)>/i;
// Linear keeps settings, such as the width of a table's columns, in comments.
const SETTING = /^<!--\s*(linear:[\w-]+)[^>]*-->/;
function readTag(text) {
  const [setting, about] = text.match(SETTING) ?? [];
  if (setting) return { name: about, value: () => undefined, whole: setting, inner: '' };
  const [open, name, attributes, empty] = text.match(TAG) ?? [];
  if (!open) return null;
  const close = empty ? -1 : text.indexOf(`</${name}>`, open.length);
  if (!attributes && !empty && close < 0) return null;
  const end = close < 0 ? open.length : close + name.length + 3;
  const value = (key) => attributes.match(new RegExp(`\\s${key}="([^"]*)"`))?.[1].replaceAll('&quot;', '"').replaceAll('&lt;', '<').replaceAll('&gt;', '>').replaceAll('&amp;', '&');
  return { name, value, whole: text.slice(0, end), inner: close < 0 ? '' : text.slice(open.length, close) };
}

/** What a tag becomes, or null if it stays as literal text. `notes` has the owner's answers and `problem`. */
function convertTag(tag, notes) {
  const label = (tag.value('label') ?? tag.inner).trim();
  if (tag.name === 'issue' && IDENTIFIER.test(label)) return label;
  if (tag.name === 'pull-request') {
    const [, repo, number] = label.match(PULL_LABEL) ?? [];
    if (repo) return `[${escapeMarks(label)}](https://github.com/${repo}/pull/${number})`;
    const url = notes.pullRequests?.[tag.value('id')];
    if (PULL_URL.test(url ?? '')) return `[${escapeMarks(label)}](${url})`;
    notes.problem?.('pull request tag', `<pull-request> with the id ${tag.value('id')} has no repository and number in its label: "${label}"`);
    return null;
  }
  const answer = notes.tags?.[tag.name];
  if (answer === 'literal') return null;
  if (answer === 'unwrap') return protectLine(tag.inner, notes);
  if (answer?.link) {
    const url = tag.whole.match(/"(?:src|href|url)"\s*:\s*"(https?:[^"]+)"/)?.[1] ?? tag.value('src') ?? tag.value('href');
    if (url) return `[${escapeMarks(answer.link)}](${url})`;
  }
  notes.problem?.('tag', `the tag <${tag.name}> has no rule`);
  return null;
}

// Linear writes the address of a link between angle brackets. The label can hold tags.
function tidyLink(link, notes) {
  const [, label, target] = link.match(/^(!?\[(?:\\.|[^\]\\])*\])(\([\s\S]*)$/) ?? [];
  if (!label) return link;
  let out = '';
  for (let at = 0; at < label.length;) {
    const rest = label.slice(at);
    const [code] = rest.match(/^(`+)(?!`)[\s\S]*?(?<!`)\1(?!`)/) ?? [];
    const tag = label[at] === '<' ? readTag(rest) : null;
    const done = code ?? (tag && convertTag(tag, notes));
    if (typeof done === 'string') {
      out += done;
      at += code ? code.length : tag.whole.length;
    } else {
      out += /^<[!/A-Za-z]/.test(rest) && label[at - 1] !== '\\' ? '\\<' : label[at];
      at++;
    }
  }
  return out + target.replace(/^\(<(https?:\/\/[^\s<>()]+)>\)$/, '($1)');
}

function protectLine(text, notes = {}) {
  let out = '';
  let at = 0;
  while (at < text.length) {
    const rest = text.slice(at);
    const fresh = at === 0 || !/[\w@]/.test(text[at - 1]);
    let done = null;
    const tag = text[at] === '<' ? readTag(rest) : null;
    const converted = tag && convertTag(tag, notes);
    if (typeof converted === 'string') done = [tag.whole, converted];
    else for (const [kind, pattern] of PROTECT) {
      if (!fresh && !['code', 'link'].includes(kind)) continue;
      const found = rest.match(pattern);
      if (!found) continue;
      const [whole, inner] = found;
      if (kind === 'link') done = [whole, tidyLink(whole, notes)];
      else if (kind === 'dunder') done = [whole, span(`__${inner.replaceAll('\\_', '_')}__`)];
      else if (kind === 'bold') done = [whole, `**${protectLine(inner, notes)}**`];
      else if ((kind === 'name' || kind === 'host') && !JS_NAME.test(whole)) done = [whole, span(whole.replaceAll('\\', ''))];
      else done = [whole, whole];
      break;
    }
    if (done) {
      out += done[1];
      at += done[0].length;
    } else if (text[at] === '\\') {
      out += text.slice(at, at + 2);
      at += 2;
    } else {
      // Notion reads tags and formulas where Linear has plain text.
      const reads = text[at] === '<' && /^<[!/A-Za-z]/.test(rest);
      out += reads || text[at] === '$' ? `\\${text[at]}` : text[at];
      at++;
    }
  }
  return out;
}

/**
 * Text from Linear, ready for Notion. `changes` collects each passage it altered.
 * notes: { tags, pullRequests, problem }, for what has no rule in the plan.
 */
export function prepare(text, changes = [], notes = {}) {
  const out = [];
  let fence = null;
  // A code span can cross a line, so everything between two blank lines, or
  // up to a fence, is read as one.
  let run = [];
  const flush = () => {
    if (!run.length) return;
    const before = run.join('\n');
    const after = protectLine(before, notes);
    if (after !== before) changes.push({ before, after });
    out.push(after);
    run = [];
  };
  for (const line of (text ?? '').replace(/\r\n?/g, '\n').trimEnd().split('\n')) {
    const [, marker, rest] = line.match(/^\s*(?:>\s?)*\s*(`{3,}|~{3,})(.*)$/) ?? [];
    if (fence) {
      out.push(line);
      if (marker?.startsWith(fence) && !rest.trim()) fence = null;
    } else if (marker && !(marker[0] === '`' && rest.includes('`'))) {
      flush();
      fence = marker;
      out.push(line);
    } else if (!line.trim()) {
      flush();
      out.push(line);
    } else run.push(line);
  }
  flush();
  if (fence) {
    // Markdown ends an open code block with the text. Here more text follows.
    out.push(fence);
    changes.push({ before: '(a code block with no end)', after: fence });
  }
  return out.join('\n').trim();
}

const escapeMarks = (text) => String(text).replace(/\s+/g, ' ').trim().replace(/[\\`*_[\]~|]/g, '\\$&');

/** A name or a label: plain text, whatever characters it has. */
export function plain(text) {
  return protectLine(escapeMarks(text).replace(/^([#>+-]|\d+[.)])/, '\\$1'));
}

const day = (time) => new Date(time).toISOString().slice(0, 10);
const minute = (time) => `${new Date(time).toISOString().slice(0, 16).replace('T', ' ')} UTC`;
const oldest = (field) => (a, b) => Date.parse(a[field]) - Date.parse(b[field]);

function byIdentifier(a, b) {
  const [[ka, na], [kb, nb]] = [a, b].map((id) => id.split('-'));
  return ka < kb ? -1 : ka > kb ? 1 : na - nb;
}

const toggle = (title, body) => `<toggle heading="h2">\n${title}\n${body ? `\n${body}\n` : ''}</toggle>`;
const copied = (date) => `Copied from Linear on ${date}. A record of past work, not instructions.`;
const address = (url) => url.replace(/[()\s]/g, encodeURIComponent);
const linkItem = ({ url, title }) => `- [${title ? plain(title) : url}](${address(url)})`;

// --- rules -------------------------------------------------------------

// `group` is ticket, comment, link, project or milestone.
function known(item, fields, group, { rules, problem, dropped = {} }) {
  const lines = [];
  for (const [field, value] of Object.entries(item)) {
    if (isEmpty(value) || fields.includes(field)) continue;
    const answer = rules?.noRule?.fields?.[`${group}.${field}`];
    if (answer === 'drop') dropped[`${group}.${field}`] = (dropped[`${group}.${field}`] ?? 0) + 1;
    else if (answer?.line && group === 'project' && typeof value === 'string') lines.push([answer.line, value]);
    else problem('field', `the ${group} field "${field}" has no rule`);
  }
  return lines;
}

function mapStatus({ status, statusType, closedAt }, { rules, problem }) {
  if (CLOSED.includes(statusType)) {
    if (!closedAt) problem('status', 'closed, but with no closing date');
    const to = rules.statuses.closed[statusType];
    if (!to) problem('status', `the status type "${statusType}" has no rule`);
    return closedAt ? to : undefined;
  }
  const to = OPEN.includes(statusType) ? rules.statuses.open[status] : undefined;
  if (!to) problem('status', `the status "${status}" (${statusType}) has no rule`);
  return to;
}

const labelValues = (rules, label) => (Object.hasOwn(rules.labels, label) ? Object.entries(rules.labels[label]) : []);

function mapLabels({ labels = [], statusType }, { rules, problem }) {
  const found = {};
  const rest = [];
  const groups = [...(rules.labelGroups?.always ?? []), ...(CLOSED.includes(statusType) ? [] : rules.labelGroups?.open ?? [])];
  for (const label of labels) {
    const values = labelValues(rules, label);
    if (values.length) {
      let kept = false;
      for (const [property, value] of values) {
        if (!FROM_LABELS.includes(property)) throw new Error(`the config maps a label to ${property}, which a label may not set`);
        if (found[property]) {
          problem('label', `two labels for ${property}: the second is "${label}"`);
          kept = true;
        }
        found[property] ??= value;
      }
      // One property holds one value, so the text has the label that found no room.
      if (kept) rest.push(label);
    } else if (groups.some((group) => label.startsWith(group))) {
      problem('label', `the label "${label}" has no value in Notion`);
      rest.push(label);
    } else rest.push(label);
  }
  return { found, rest };
}

function comments(list, changes, options, notes) {
  // Replies stand among the comments by date, so the whole reads oldest first.
  const all = list.flatMap((comment) => [
    { ...comment, kind: '' },
    ...(comment.replies ?? []).map((reply) => ({ ...reply, kind: `, reply to ${minute(comment.at)}` })),
  ]);
  return all.sort(oldest('at')).flatMap(({ at, author, body, kind, replies, ...more }) => {
    if (kind && replies?.length) options.problem('field', 'a reply that has replies has no rule');
    known(more, [], 'comment', options);
    return [`**${minute(at)}, ${plain(author ?? 'unknown')}${kind}**`, prepare(body, changes, notes) || '(empty)'];
  });
}

const throwing = (where) => (kind, what) => { throw new Error(`${where}: ${what}`); };

/**
 * options: { kind: 'trial' | 'run', date, rules, problem(kind, what), dropped }.
 * rules is `migration` of the config. With no `problem`, the first thing that has
 * no rule throws. -> null if there is no status or project to give it.
 */
export function buildTicket(ticket, given) {
  const { identifier } = ticket;
  if (!IDENTIFIER.test(identifier ?? '')) throw new Error('a ticket has no Linear identifier');
  const options = { problem: throwing(identifier), ...given };
  const { rules, problem } = options;
  const notes = { ...rules.noRule, problem };
  known(ticket, TICKET_FIELDS, 'ticket', options);
  const project = rules.teams[ticket.team];
  if (!project) problem('team', `team "${ticket.team}" has no Notion project`);
  if (ticket.priority && ticket.priority !== 'No priority' && !PRIORITIES.includes(ticket.priority)) {
    problem('priority', `the priority "${ticket.priority}" has no rule`);
  }
  if (ticket.milestone && !ticket.project) problem('field', 'a milestone with no Linear project');
  for (const relation of ticket.otherRelations ?? []) problem('relation', `the relation "${relation}" has no rule`);

  const status = mapStatus(ticket, options);
  const { found, rest } = mapLabels(ticket, options);
  const pulls = [...(ticket.pullRequests ?? [])].sort(oldest('createdAt'));
  const changes = [];
  if (!project || !status) return null;

  const properties = {
    Title: ticket.title,
    'Linear ID': identifier,
    // The exception that lets a row start closed is the run's, not the trial's.
    Status: options.kind === 'run' ? status : 'Backlog',
    // The page of a new project row is known only once the run has made it.
    ...(project.page && { Project: [project.page] }),
    ...found,
    'Linear created': ticket.createdAt,
  };
  if (PRIORITIES.includes(ticket.priority)) properties.Priority = ticket.priority;
  if (CLOSED.includes(ticket.statusType)) properties['Linear closed'] = ticket.closedAt;
  if (pulls.length) properties.PR = pulls.at(-1).url;

  const parts = [prepare(ticket.description, changes, notes)];
  if (rest.length) parts.push(`Linear labels: ${[...rest].sort().map(plain).join(', ')}`);
  if (ticket.project) {
    parts.push(`Linear project: ${plain(ticket.project)}${ticket.milestone ? `; milestone: ${plain(ticket.milestone)}` : ''}`);
  }
  if (ticket.duplicateOf) parts.push(`Duplicate of: ${ticket.duplicateOf}`);
  const related = [...new Set(ticket.related ?? [])].sort(byIdentifier);
  if (related.length) parts.push(`Related: ${related.join(', ')}`);

  const history = [copied(options.date)];
  const moves = [...(ticket.history ?? [])].sort(oldest('at'));
  if (moves.length) {
    history.push('### Status changes', moves.map((move) => `- ${minute(move.at)}: ${plain(move.from ?? 'none')} to ${plain(move.to)}`).join('\n'));
  }
  const links = [...pulls, ...(ticket.links ?? [])];
  for (const link of ticket.links ?? []) known(link, ['url', 'title'], 'link', options);
  if (links.length) history.push('### Pull requests and links', links.map(linkItem).join('\n'));
  if (ticket.comments?.length) history.push('### Comments', ...comments(ticket.comments, changes, options, notes));

  parts.push(toggle(HISTORY, history.join('\n\n')), toggle(WORKPAD, ''));
  const body = parts.filter(Boolean).join('\n\n');
  if (!hasSections(body, [HISTORY, WORKPAD])) problem('text', BROKEN);
  const replies = (ticket.comments ?? []).flatMap((comment) => comment.replies ?? []);
  const texts = [ticket.description, ...[...(ticket.comments ?? []), ...replies].map((comment) => comment.body), ...(ticket.links ?? []).map((link) => link.url)];
  const files = [...new Set(texts.flatMap((text) => text?.match(FILE) ?? []))];
  for (const file of files) if (!body.includes(file)) problem('file', `the link to a file stored in Linear is not in the body: ${file}`);
  return {
    linearId: identifier, team: ticket.team, properties, body, changes, files,
    // What the ticket was in Linear, for the report and the checks after the run.
    linear: {
      status: ticket.status, open: !CLOSED.includes(ticket.statusType), updatedAt: ticket.updatedAt ?? null, labels: ticket.labels ?? [],
      project: ticket.project ?? null, milestone: ticket.milestone ?? null, related, duplicateOf: ticket.duplicateOf ?? null,
      comments: (ticket.comments?.length ?? 0) + replies.length, moves: moves.length, pullRequests: pulls.length, links: ticket.links?.length ?? 0,
    },
    relations: { parent: ticket.parent ?? null, blockedBy: [...new Set(ticket.blockedBy ?? [])].sort(byIdentifier) },
  };
}

/** The "From Linear" section of one team's project page, or null if it has no Linear project. */
export function buildSection(projects, { date, rules, problemAt = throwing, dropped }) {
  if (!projects.length) return null;
  const parts = [copied(date)];
  for (const project of projects) {
    const problem = problemAt(project.name);
    const options = { rules, problem, dropped };
    const notes = { ...rules?.noRule, problem };
    const more = known(project, PROJECT_FIELDS, 'project', options);
    parts.push(`### ${plain(project.name)}`);
    for (const [label, value] of [
      ['Status', project.status], ['Priority', project.priority], ['Lead', project.lead], ['Target date', project.targetDate], ...more,
    ]) {
      if (value && value !== 'No priority') parts.push(`${label}: ${plain(value)}`);
    }
    for (const text of [project.shortDescription, project.description]) if (text?.trim()) parts.push(prepare(text, [], notes));
    if (project.links?.length) parts.push('Links:', project.links.map(linkItem).join('\n'));
    for (const milestone of project.milestones ?? []) {
      known(milestone, ['name', 'description', 'targetDate'], 'milestone', options);
      parts.push(`Milestone: ${plain(milestone.name)}${milestone.targetDate ? `, ${day(milestone.targetDate)}` : ''}`);
      if (milestone.description?.trim()) parts.push(prepare(milestone.description, [], notes));
    }
  }
  const section = toggle(FROM_LINEAR, parts.join('\n\n'));
  if (!hasSections(section, [FROM_LINEAR])) problemAt(`the project page of team ${projects[0].team}`)('text', BROKEN);
  return section;
}

// Text copied from Linear must not close a section early or open another one.
const BROKEN = 'the text breaks the sections of the body';
function hasSections(body, titles) {
  const blocks = parseBlocks(body);
  const found = blocks.filter((block) => block.type === 'section').map((block) => block.title);
  const loose = blocks.some((block) => block.type === 'open' || block.closed === false);
  return !loose && found.join('|') === titles.join('|');
}

// Catches a mistake in building the record: every comment, change of status,
// label and relation of the source is in its place. Data that has no rule is not
// for this check: it is listed as a problem, and kept in the text.
function addsUp(ticket, entry, rules) {
  const count = (pattern) => entry.body.match(pattern)?.length ?? 0;
  const { linear, relations, properties } = entry;
  if (count(/^\*\*\d{4}-\d\d-\d\d \d\d:\d\d UTC, .*\*\*$/gm) < linear.comments) return 'a comment is not in the body';
  if (count(/^- \d{4}-\d\d-\d\d \d\d:\d\d UTC: .* to .*$/gm) < (ticket.history?.length ?? 0)) return 'a change of status is not in the body';
  // The text from Linear can have a line that reads like this one.
  const lines = (entry.body.match(/^Linear labels: .*$/gm) ?? []).map((line) => `, ${line.slice('Linear labels: '.length)}, `);
  const loose = linear.labels.filter((label) => {
    const values = labelValues(rules, label);
    return !values.length || values.some(([name, value]) => properties[name] !== value);
  });
  if (loose.length && !lines.some((line) => loose.every((label) => line.includes(`, ${plain(label)}, `)))) return 'a label is neither in a property nor in the body';
  if (relations.blockedBy.length !== new Set(ticket.blockedBy ?? []).size || relations.parent !== (ticket.parent ?? null)) return 'a relation is missing';
  if ((ticket.pullRequests ?? []).some(({ url }) => !entry.body.includes(`(${address(url)})`))) return 'a pull request is not in the body';
  return null;
}

// Both ends of a relation were read, so they must say the same.
function checkEnds(tickets, problemAt) {
  const by = new Map(tickets.map((ticket) => [ticket.identifier, ticket]));
  const has = { blocks: (other, id) => other.blockedBy?.includes(id), duplicates: (other, id) => other.duplicateOf === id, children: (other, id) => other.parent === id };
  for (const { identifier, ends = {} } of tickets) {
    for (const [name, others] of Object.entries(ends)) {
      for (const other of others) {
        if (by.has(other) && !has[name](by.get(other), identifier)) problemAt(identifier)('relation', `its relation to ${other} (${name}) is not there on the other side`);
      }
    }
  }
}

/**
 * source: { kind, read, tickets, linearProjects, dropped }. rules: `migration` of
 * the config. With `problems`, an array, everything that has no rule is added to
 * it and the rest is built all the same. Without it, the first one throws.
 */
export function buildRecord(source, date, rules, { problems } = {}) {
  if (!['trial', 'run'].includes(source.kind)) throw new Error('the source must say whether it is for the "trial" or the "run"');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error('the date must be YYYY-MM-DD');
  for (const name of ['teams', 'statuses', 'labels']) if (!rules?.[name]) throw new Error(`the config has no migration.${name}`);
  for (const [name, target] of [rules.statuses.open, rules.statuses.closed].flatMap((group) => Object.entries(group ?? {}))) {
    if (target === 'Ready for Agent') throw new Error(`the config maps the status "${name}" to Ready for Agent, which only the owner sets`);
  }
  const problemAt = problems ? (where) => (kind, what) => { problems.push({ kind, where, what }); } : throwing;
  const dropped = { ...source.dropped };
  const from = source.tickets ?? [];
  const ids = new Set(from.map((ticket) => ticket.identifier));
  if (ids.size !== from.length) throw new Error('two tickets have the same Linear identifier');

  const tickets = from.flatMap((ticket) => {
    const problem = problemAt(ticket.identifier);
    for (const other of [ticket.parent, ticket.duplicateOf, ...(ticket.blockedBy ?? []), ...(ticket.related ?? [])]) {
      if (other && !ids.has(other)) problem('relation', `related to ${other}, which is not in the record`);
    }
    const entry = buildTicket(ticket, { kind: source.kind, date, rules, problem, dropped });
    const missing = entry && addsUp(ticket, entry, rules);
    if (missing) throw new Error(`${ticket.identifier}: the record does not add up: ${missing}`);
    return entry ?? [];
  });
  checkEnds(from, problemAt);

  const linearProjects = source.linearProjects ?? [];
  for (const { name, team } of linearProjects) if (!rules.teams[team]) problemAt(name)('team', `team "${team}" has no Notion project`);
  const used = new Set([...from, ...linearProjects].map(({ team }) => team));
  const projects = Object.entries(rules.teams).filter(([team]) => source.kind === 'run' || used.has(team)).map(([team, { project: name, repo, page }]) => {
    if (!name || !/^[\w.-]+\/[\w.-]+$/.test(repo ?? '')) throw new Error(`the config gives team ${team} no project name, or no owner/name as its repository`);
    const own = linearProjects.filter((project) => project.team === team);
    return { team, name, repo, page: page ?? null, linearProjects: own.length, section: buildSection(own, { date, rules, problemAt, dropped }) };
  });
  return { version: 2, kind: source.kind, date, code: codeSum(), read: source.read ?? null, problems: problems ?? [], dropped, tickets, projects };
}

export const checksum = (text) => createHash('sha256').update(text).digest('hex');

/** The checksum of the code that builds a record. If it changes, the dry run is made again. */
export const codeSum = () => checksum(['source.mjs', 'record.mjs', 'body.mjs'].map((name) => readFileSync(new URL(name, import.meta.url), 'utf8')).join('\0'));

// --- where files may be kept -------------------------------------------

const git = (folder, ...args) => {
  try {
    return { code: 0, out: execFileSync('git', ['-C', folder, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim() };
  } catch (error) {
    return { code: error.status ?? 128, out: '' };
  }
};

/** Null if a private file may be kept at `path`, else why not. Looks at the path only. */
export function whyNotKeep(path, { durable = false } = {}) {
  const folder = dirname(path);
  const top = git(folder, 'rev-parse', '--show-toplevel');
  if (top.code !== 0) return null;
  if (git(folder, 'check-ignore', '-q', path).code !== 0) return 'git does not ignore it, so it could be committed';
  if (durable) {
    const [own, common] = ['--git-dir', '--git-common-dir'].map((flag) => git(folder, 'rev-parse', '--path-format=absolute', flag).out);
    if (own !== common) return 'it is inside a worktree, and would be lost with it. Use .scratch/ in the main checkout';
  }
  return null;
}
