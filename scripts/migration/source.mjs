// Turns the pages that the Linear connector returned, saved as they came, into
// the source that the record is built from. It contacts nothing. A field that
// is not used here stays on the ticket under its own name, so that the build
// finds it and stops if it has no rule. Rules: docs/migration-plan.md.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const all = (...names) => Object.fromEntries(names.map((name) => [name, true]));
const COMMENT = all('body', 'author', 'authorName', 'botActor', 'onBehalfOf', 'importedFrom', 'createdAt', 'quotedText', 'isResolved', 'isResolvingComment', 'reactions');
/** What to ask the connector for: a selection for ListIssues and one for ListProjects. */
export const SELECT = {
  issues: {
    ...all(
      'identifier', 'title', 'description', 'status', 'statusType', 'priority', 'estimate', 'dueDate', 'team', 'project', 'projectMilestone', 'projectInitiatives',
      'creator', 'externalUserCreator', 'asksRequester', 'asksExternalUserRequester', 'integrationSourceType', 'assignee', 'delegate', 'subscribers', 'sharedWith',
      'createdAt', 'updatedAt', 'startedAt', 'completedAt', 'canceledAt', 'startedTriageAt', 'triagedAt', 'snoozedUntilAt', 'addedToProjectAt',
      'slaBreachesAt', 'slaStartedAt', 'slaType', 'archivedAt', 'trashed', 'cycle', 'labels', 'hasRecurringTemplate', 'lastAppliedTemplate',
      'parentIssue', 'subIssues', 'reactions', 'customerRequests', 'documents', 'relations', 'releases', 'attachments', 'syncedWith', 'stateHistory', 'url',
    ),
    comments: { select: { ...COMMENT, replies: { select: { ...COMMENT, replies: true } } } },
    pullRequests: { select: all('url', 'title', 'createdAt', 'openedAt') },
  },
  projects: {
    ...all(
      'name', 'identifier', 'description', 'content', 'status', 'statusType', 'priority', 'health', 'initiatives', 'labels', 'lead', 'leadTeam', 'creator', 'members', 'teams',
      'createdAt', 'updatedAt', 'startedAt', 'completedAt', 'canceledAt', 'archivedAt', 'trashed', 'startDate', 'targetDate', 'comments', 'customerRequests', 'documents',
      'relations', 'links', 'attachments', 'slackChannel', 'microsoftTeamsChannel', 'icon', 'color', 'url',
    ),
    milestones: { select: all('name', 'description', 'targetDate', 'status', 'comments') },
    updates: { select: all('createdAt') },
  },
};

// Read, and not content of its own: an address or a name for the same thing,
// or a time that the status changes or the dates in the record give as well.
const SAME = {
  ticket: ['id', 'url', 'startedAt', 'startedTriageAt', 'triagedAt', 'subIssues'],
  project: ['id', 'url', 'identifier', 'statusType', 'leadTeam'],
  comment: ['id', 'url', 'updatedAt'],
  milestone: ['id', 'url'],
  link: ['id', 'createdAt', 'updatedAt', 'creator', 'sourceType'],
};
/** Dropped by the plan, and counted. */
export const DROPPED = {
  ticket: ['creator', 'assignee', 'updatedAt', 'subscribers', 'reactions'], project: ['updates'], comment: ['reactions'], milestone: [], link: [],
};

/** Fields that Linear has and that are not asked for. The report names them. */
export const NOT_READ = [
  'ticket: the name of its git branch, reminders and marks of the SLA and of triage suggestions, the count of customers',
  'comment: the time of its last edit',
  'pull request: everything but its address, title and dates, which GitHub holds',
  'project: its progress in percent, its scratch notes and the template it was made from',
];

export const isEmpty = (value) => value === null || value === undefined || value === '' || value === false
  || (Array.isArray(value) && !value.length) || (Array.isArray(value.items) && !value.items.length);

// --- pages -----------------------------------------------------------------

/** -> { teams: { <key>: [issue] }, projects: [], read: { from, to } }. Stops if a page is missing. */
export function readPages(folder) {
  const groups = {};
  let projects = null;
  const times = [];
  for (const name of readdirSync(folder).filter((file) => file.endsWith('.json')).sort()) {
    const path = join(folder, name);
    let page;
    try {
      page = JSON.parse(readFileSync(path, 'utf8'));
    } catch {
      throw new Error(`the page ${name} is not JSON`);
    }
    const items = page.issues ?? page.projects;
    if (!Array.isArray(items) || page.page?.count !== items.length) throw new Error(`the page ${name} is not one that the connector returned whole`);
    times.push(statSync(path).mtimeMs);
    if (page.projects) {
      if (page.page.hasMore || (page.totalCount ?? items.length) !== items.length) throw new Error('the list of projects is not whole');
      projects = items;
    } else if (items.length) {
      const key = items[0].team?.key;
      if (!key || items.some((item) => item.team?.key !== key)) throw new Error(`the page ${name} is not of one team`);
      (groups[key] ??= []).push(page);
    }
  }
  if (!Object.keys(groups).length) throw new Error('there is no page of tickets in that folder');
  const teams = {};
  for (const [key, pages] of Object.entries(groups)) {
    pages.sort((a, b) => a.page.offset - b.page.offset);
    let next = 0;
    for (const { page } of pages) {
      if (page.offset !== next) throw new Error(`${key}: the page that starts at ${next} is missing, or one is there twice`);
      next += page.count;
    }
    if (pages.at(-1).page.hasMore !== false) throw new Error(`${key}: the last page is missing`);
    teams[key] = pages.flatMap(({ issues }) => issues);
    const seen = new Set();
    for (const { identifier } of teams[key]) {
      if (seen.has(identifier)) throw new Error(`${identifier} is there twice: tickets were added or moved while the pages were read. Read this team again`);
      seen.add(identifier);
    }
  }
  const iso = (time) => new Date(time).toISOString();
  return { teams, projects, read: { from: iso(Math.min(...times)), to: iso(Math.max(...times)) } };
}

// --- one ticket ------------------------------------------------------------

function whole(where, name, value) {
  if (value?.page) {
    const { count, totalCount, hasMore } = value.page;
    if (hasMore || (totalCount ?? count) !== value.items.length) throw new Error(`${where}: the list "${name}" is not whole`);
    return value.items;
  }
  return value ?? [];
}

// The connector writes this in front of a text of which it gives only a part.
function text(where, value) {
  if (/^\[lines \d+-\d+ of \d+\]/.test(value ?? '')) throw new Error(`${where}: a text was cut by the connector`);
  return value;
}

// The signature in the address of a stored file is a key that expires, and is
// another one at each read.
export const steadyUrl = (url) => (/^https:\/\/uploads\.linear\.app\//.test(url) ? url.replace(/\?signature=[^\s)>"]*$/, '') : url);

function rest(item, used, group) {
  return Object.fromEntries(Object.entries(item)
    .filter(([name, value]) => !isEmpty(value) && ![...used, ...SAME[group], ...DROPPED[group]].includes(name)));
}

function comment(where, item, dropped) {
  if (!isEmpty(item.reactions)) dropped['comment.reactions'] = (dropped['comment.reactions'] ?? 0) + 1;
  const replies = whole(where, 'replies', item.replies);
  return {
    at: item.createdAt, author: item.author?.name ?? item.authorName ?? item.botActor?.name ?? null, body: text(where, item.body),
    ...rest(item, ['createdAt', 'author', 'authorName', 'botActor', 'body', 'replies'], 'comment'),
    ...(replies.length && { replies: replies.map((reply) => comment(where, reply, dropped)) }),
  };
}

const USED = [
  'identifier', 'title', 'description', 'status', 'statusType', 'priority', 'team', 'project', 'projectMilestone', 'createdAt', 'completedAt', 'canceledAt',
  'labels', 'parentIssue', 'comments', 'relations', 'pullRequests', 'attachments', 'stateHistory',
];
const RELATIONS = {
  'blockedBy inbound': 'blockedBy', 'blocks outbound': 'blocks', 'related inbound': 'related', 'related outbound': 'related',
  'duplicate outbound': 'duplicateOf', 'duplicate inbound': 'duplicates',
};

function ticketFrom(issue, dropped) {
  const where = issue.identifier;
  for (const name of Object.keys(SELECT.issues)) if (!(name in issue)) throw new Error(`${where}: the connector did not give the field "${name}"`);
  for (const name of DROPPED.ticket) if (!isEmpty(issue[name])) dropped[`ticket.${name}`] = (dropped[`ticket.${name}`] ?? 0) + 1;
  const links = { blockedBy: [], blocks: [], related: [], duplicateOf: [], duplicates: [] };
  const relations = [];
  for (const { relationType, direction, issue: other } of whole(where, 'relations', issue.relations)) {
    const name = RELATIONS[`${relationType} ${direction}`];
    if (name) links[name].push(other.identifier);
    else relations.push(`${relationType} ${direction} ${other?.identifier}`);
  }
  if (links.duplicateOf.length > 1) relations.push(...links.duplicateOf.slice(1).map((other) => `a second duplicate of ${other}`));
  let from = null;
  const history = [...whole(where, 'stateHistory', issue.stateHistory)].sort((a, b) => Date.parse(a.startedAt) - Date.parse(b.startedAt))
    .map(({ state, startedAt }) => ({ at: startedAt, from, to: (from = state.name) }));
  return {
    identifier: where, team: issue.team.key, title: issue.title, description: text(where, issue.description), status: issue.status, statusType: issue.statusType,
    priority: issue.priority, labels: whole(where, 'labels', issue.labels).map(({ name }) => name),
    createdAt: issue.createdAt, closedAt: issue.completedAt ?? issue.canceledAt ?? null, updatedAt: issue.updatedAt,
    project: issue.project?.name ?? null, milestone: issue.projectMilestone?.name ?? null, parent: issue.parentIssue?.identifier ?? null,
    blockedBy: links.blockedBy, related: [...new Set(links.related)], duplicateOf: links.duplicateOf[0] ?? null,
    pullRequests: whole(where, 'pullRequests', issue.pullRequests).map(({ url, title, openedAt, createdAt }) => ({ url, title, createdAt: openedAt ?? createdAt })),
    links: whole(where, 'attachments', issue.attachments).map(({ url, title, ...more }) => ({ url: steadyUrl(url), title, ...rest(more, [], 'link') })),
    history, comments: whole(where, 'comments', issue.comments).map((item) => comment(where, item, dropped)),
    ...rest(issue, USED, 'ticket'),
    // These have no rule, or are the other end of a relation. The build checks them.
    ...(relations.length && { otherRelations: relations }),
    ends: { blocks: links.blocks, duplicates: links.duplicates, children: whole(where, 'subIssues', issue.subIssues).map(({ identifier }) => identifier) },
  };
}

function projectFrom(project, dropped) {
  const where = project.name;
  for (const name of Object.keys(SELECT.projects)) if (!(name in project)) throw new Error(`${where}: the connector did not give the field "${name}"`);
  const updates = whole(where, 'updates', project.updates);
  dropped['project.updates'] = (dropped['project.updates'] ?? 0) + updates.length;
  const teams = whole(where, 'teams', project.teams).map(({ key }) => key);
  return {
    name: project.name, team: teams[0], status: project.status?.name ?? null, priority: project.priority, lead: project.lead?.name ?? null, targetDate: project.targetDate,
    shortDescription: text(where, project.description), description: text(where, project.content), links: whole(where, 'links', project.links).map(({ url, title }) => ({ url, title })),
    milestones: whole(where, 'milestones', project.milestones).map(({ name, description, targetDate, ...more }) => ({ name, description, targetDate, ...rest(more, [], 'milestone') })),
    updates: updates.map(({ createdAt }) => createdAt),
    ...rest(project, ['name', 'teams', 'status', 'priority', 'lead', 'targetDate', 'description', 'content', 'links', 'milestones'], 'project'),
    ...(teams.length > 1 && { teams }),
  };
}

/** What readPages returned -> the source of the record. */
export function buildSource({ teams, projects, read }) {
  if (!projects) throw new Error('there is no page of projects in that folder');
  const dropped = {};
  const tickets = Object.values(teams).flat().map((issue) => ticketFrom(issue, dropped));
  return { kind: 'run', read, tickets, linearProjects: projects.map((project) => projectFrom(project, dropped)), dropped };
}

/** A later read against the record (F16). -> [{ id, what }], empty if Linear is as it was. */
export function compareRead({ teams }, record) {
  const now = new Map(Object.values(teams).flat().map(({ identifier, updatedAt }) => [identifier, updatedAt]));
  const out = [];
  for (const { linearId, linear } of record.tickets) {
    if (!now.has(linearId)) out.push({ id: linearId, what: 'gone' });
    else if (Date.parse(now.get(linearId)) !== Date.parse(linear.updatedAt)) out.push({ id: linearId, what: `changed, last updated ${now.get(linearId)}` });
    now.delete(linearId);
  }
  return [...out, ...[...now.keys()].map((id) => ({ id, what: 'new' }))];
}
