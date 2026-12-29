// Turns tickets and projects as read from Linear into the record that the
// migration writes from. The rules are in docs/migration-plan.md. A value with
// no rule throws, so nothing is dropped in silence.
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { dirname } from 'node:path';
import { parseBlocks } from './body.mjs';

export const HISTORY = 'Linear history';
export const FROM_LINEAR = 'From Linear';
export const WORKPAD = 'Workpad';

const CLOSED = { completed: 'Done', canceled: 'Canceled', duplicate: 'Duplicate' };
const OPEN = {
  Triage: 'Triage', Watch: 'Watch', Backlog: 'Backlog', Todo: 'Backlog', 'Ready for Agent': 'Backlog',
  'In Progress': 'In Progress', Rework: 'Rework', 'In Review': 'In Review', 'Human Review': 'In Review', Merging: 'Merging',
};
const PRIORITIES = ['Urgent', 'High', 'Medium', 'Low'];
const TYPES = ['Feature', 'Bug', 'Improvement'];
const SOURCES = ['Human', 'Product Scout', 'Repo Steward', 'Observability Steward'];
const TICKET_FIELDS = [
  'identifier', 'team', 'title', 'description', 'status', 'statusType', 'priority', 'labels', 'createdAt', 'closedAt', 'updatedAt',
  'project', 'milestone', 'parent', 'blockedBy', 'related', 'duplicateOf', 'pullRequests', 'links', 'history', 'comments',
  'assignee', 'creator',
];
const PROJECT_FIELDS = ['name', 'team', 'status', 'priority', 'lead', 'targetDate', 'shortDescription', 'description', 'links', 'milestones', 'updates'];

// --- text --------------------------------------------------------------

const EXTENSIONS = 'md|markdown|txt|json|jsonl|ya?ml|toml|lock|csv|sql|html?|css|scss|m?jsx?|cjs|m?tsx?|py|rb|rs|go|java|kt|swift|c|h|cpp|sh|bash|zsh|env|plist|xcconfig|png|jpe?g|gif|svg|pdf|zip|app|log';
const HOSTS = 'com|org|net|io|dev|app|ai|co|sh|me|so|xyz|gg|us|uk|de';
// What Notion would turn into a link or into bold, tried in this order.
const PROTECT = [
  ['code', /^(`+)(?!`)[\s\S]*?(?<!`)\1(?!`)/],
  ['tag', /^<issue\b[^>]*?\blabel="([^"]+)"[^>]*?(?:\/>|>[^<]*<\/issue>)/],
  ['tag', /^<issue\b[^>]*>([^<]+)<\/issue>/],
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

function protectLine(text) {
  let out = '';
  let at = 0;
  while (at < text.length) {
    const rest = text.slice(at);
    const fresh = at === 0 || !/[\w@]/.test(text[at - 1]);
    let done = null;
    for (const [kind, pattern] of PROTECT) {
      if (!fresh && !['code', 'tag', 'link'].includes(kind)) continue;
      const found = rest.match(pattern);
      if (!found) continue;
      const [whole, inner] = found;
      if (kind === 'tag') done = [whole, inner.trim()];
      else if (kind === 'dunder') done = [whole, span(`__${inner.replaceAll('\\_', '_')}__`)];
      else if (kind === 'bold') done = [whole, `**${protectLine(inner)}**`];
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
      const tag = text[at] === '<' && /^<[!/A-Za-z]/.test(rest);
      out += tag || text[at] === '$' ? `\\${text[at]}` : text[at];
      at++;
    }
  }
  return out;
}

/** Text from Linear, ready for Notion. `changes` collects each line it altered. */
export function prepare(text, changes = []) {
  const out = [];
  let fence = null;
  // A code span can cross a line, so everything between two blank lines, or
  // up to a fence, is read as one.
  let run = [];
  const flush = () => {
    if (!run.length) return;
    const before = run.join('\n');
    const after = protectLine(before);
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

/** A name or a label: plain text, whatever characters it has. */
export function plain(text) {
  return protectLine(String(text).replace(/\s+/g, ' ').trim()
    .replace(/[\\`*_[\]~|]/g, '\\$&').replace(/^([#>+-]|\d+[.)])/, '\\$1'));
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
const linkItem = ({ url, title }) => `- [${title ? plain(title) : url}](${url.replace(/[()\s]/g, encodeURIComponent)})`;

// --- rules -------------------------------------------------------------

function known(item, fields, name) {
  for (const [field, value] of Object.entries(item)) {
    const empty = value === null || value === undefined || value === '' || (Array.isArray(value) && !value.length);
    if (!empty && !fields.includes(field)) throw new Error(`${name}: the field "${field}" has no rule`);
  }
}

function mapStatus({ identifier, status, statusType, closedAt }) {
  if (statusType in CLOSED) {
    if (!closedAt) throw new Error(`${identifier}: closed, but with no closing date`);
    return CLOSED[statusType];
  }
  if (!['triage', 'backlog', 'unstarted', 'started'].includes(statusType) || !(status in OPEN)) {
    throw new Error(`${identifier}: the status "${status}" (${statusType}) has no rule`);
  }
  return OPEN[status];
}

function mapLabels({ identifier, labels = [] }, workstreams) {
  const found = {};
  const rest = [];
  const set = (property, value) => {
    if (found[property]) throw new Error(`${identifier}: two labels for ${property}`);
    found[property] = value;
  };
  for (const label of labels) {
    const source = label.match(/^source:\s*(.+)$/i)?.[1];
    if (TYPES.includes(label)) set('Type', label);
    else if (source) {
      const value = SOURCES.find((name) => name.toLowerCase() === source.trim().toLowerCase());
      if (!value) throw new Error(`${identifier}: the label "${label}" has no rule`);
      set('Source', value);
    } else if (Object.hasOwn(workstreams, label)) set('Workstream', workstreams[label]);
    else rest.push(label);
  }
  return { found, rest };
}

function comments(list, changes) {
  // Replies stand among the comments by date, so the whole reads oldest first.
  const all = list.flatMap((comment) => [
    { ...comment, kind: '' },
    ...(comment.replies ?? []).map((reply) => ({ ...reply, kind: `, reply to ${minute(comment.at)}` })),
  ]);
  return all.sort(oldest('at')).flatMap(({ at, author, body, kind }) => [
    `**${minute(at)}, ${plain(author ?? 'unknown')}${kind}**`,
    prepare(body, changes) || '(empty)',
  ]);
}

/**
 * options: { kind: 'trial' | 'run', date, projects: { <team>: <page id> },
 *            workstreams: { <label>: <option> } }
 */
export function buildTicket(ticket, options) {
  const { identifier } = ticket;
  if (!/^[A-Z][A-Z0-9]*-\d+$/.test(identifier ?? '')) throw new Error('a ticket has no Linear identifier');
  known(ticket, TICKET_FIELDS, identifier);
  const project = options.projects?.[ticket.team];
  if (!project) throw new Error(`${identifier}: team "${ticket.team}" has no Notion project`);
  if (ticket.priority && ticket.priority !== 'No priority' && !PRIORITIES.includes(ticket.priority)) {
    throw new Error(`${identifier}: the priority "${ticket.priority}" has no rule`);
  }
  if (ticket.milestone && !ticket.project) throw new Error(`${identifier}: a milestone with no Linear project`);

  const status = mapStatus(ticket);
  const { found, rest } = mapLabels(ticket, options.workstreams ?? {});
  const pulls = [...(ticket.pullRequests ?? [])].sort(oldest('createdAt'));
  const changes = [];

  const properties = {
    Title: ticket.title,
    'Linear ID': identifier,
    // The exception that lets a row start closed is the run's, not the trial's.
    Status: options.kind === 'run' ? status : 'Backlog',
    Project: [project],
    ...found,
    'Linear created': ticket.createdAt,
  };
  if (PRIORITIES.includes(ticket.priority)) properties.Priority = ticket.priority;
  if (ticket.statusType in CLOSED) properties['Linear closed'] = ticket.closedAt;
  if (pulls.length) properties.PR = pulls.at(-1).url;

  const parts = [prepare(ticket.description, changes)];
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
  if (links.length) history.push('### Pull requests and links', links.map(linkItem).join('\n'));
  if (ticket.comments?.length) history.push('### Comments', ...comments(ticket.comments, changes));

  parts.push(toggle(HISTORY, history.join('\n\n')), toggle(WORKPAD, ''));
  const body = parts.filter(Boolean).join('\n\n');
  checkSections(identifier, body, [HISTORY, WORKPAD]);
  return {
    linearId: identifier, properties, body, changes,
    relations: { parent: ticket.parent ?? null, blockedBy: [...new Set(ticket.blockedBy ?? [])].sort(byIdentifier) },
  };
}

/** The "From Linear" section of one team's project page, or null if it has no Linear project. */
export function buildSection(projects, { date }) {
  if (!projects.length) return null;
  const parts = [copied(date)];
  for (const project of projects) {
    known(project, PROJECT_FIELDS, 'a Linear project');
    parts.push(`### ${plain(project.name)}`);
    for (const [label, value] of [
      ['Status', project.status], ['Priority', project.priority], ['Lead', project.lead], ['Target date', project.targetDate],
    ]) {
      if (value && value !== 'No priority') parts.push(`${label}: ${plain(value)}`);
    }
    for (const text of [project.shortDescription, project.description]) if (text?.trim()) parts.push(prepare(text));
    if (project.links?.length) parts.push('Links:', project.links.map(linkItem).join('\n'));
    for (const milestone of project.milestones ?? []) {
      parts.push(`Milestone: ${plain(milestone.name)}${milestone.targetDate ? `, ${day(milestone.targetDate)}` : ''}`);
      if (milestone.description?.trim()) parts.push(prepare(milestone.description));
    }
  }
  const section = toggle(FROM_LINEAR, parts.join('\n\n'));
  checkSections('a project page', section, [FROM_LINEAR]);
  return section;
}

// Text copied from Linear must not close a section early or open another one.
function checkSections(name, body, titles) {
  const blocks = parseBlocks(body);
  const found = blocks.filter((block) => block.type === 'section').map((block) => block.title);
  const loose = blocks.some((block) => block.type === 'open' || block.closed === false);
  if (loose || found.join('|') !== titles.join('|')) throw new Error(`${name}: the text breaks the sections of the body`);
}

/** source: { kind, projects, workstreams, tickets, linearProjects } */
export function buildRecord(source, date) {
  if (!['trial', 'run'].includes(source.kind)) throw new Error('the source must say whether it is for the "trial" or the "run"');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error('the date must be YYYY-MM-DD');
  const options = { ...source, date };
  const tickets = (source.tickets ?? []).map((ticket) => buildTicket(ticket, options));
  const ids = new Set(tickets.map((ticket) => ticket.linearId));
  if (ids.size !== tickets.length) throw new Error('two tickets have the same Linear identifier');
  source.tickets?.forEach((ticket) => {
    for (const other of [ticket.parent, ticket.duplicateOf, ...(ticket.blockedBy ?? []), ...(ticket.related ?? [])]) {
      if (other && !ids.has(other)) throw new Error(`${ticket.identifier}: related to ${other}, which is not in the record`);
    }
  });
  const teams = [...new Set((source.linearProjects ?? []).map((project) => project.team))];
  for (const team of teams) if (!source.projects?.[team]) throw new Error(`team "${team}" has no Notion project`);
  const projects = teams.map((team) => ({
    team, page: source.projects[team], section: buildSection(source.linearProjects.filter((project) => project.team === team), { date }),
  }));
  return { version: 1, kind: source.kind, date, tickets, projects };
}

export const checksum = (text) => createHash('sha256').update(text).digest('hex');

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
