// The report of the dry run: what the run would create, what needs the owner,
// and the totals. It is made from the record alone, and holds names from Linear,
// so it stays beside the record and out of the repository.
import { NOT_READ } from './source.mjs';

const by = (items, key) => {
  const out = {};
  for (const item of items) for (const name of [].concat(key(item))) (out[name] ??= []).push(item);
  return out;
};
const add = (table, name, team, count = 1) => {
  if (!count) return;
  table[name] ??= {};
  table[name][team] = (table[name][team] ?? 0) + count;
};

/** -> { <what>: { <team>: count } } */
export function totals({ tickets, projects }) {
  const out = {};
  for (const { team, properties, linear, relations, files } of tickets) {
    const count = (name, number) => add(out, name, team, number);
    count('Tickets');
    count(linear.open ? 'Open' : 'Closed');
    count(`Status ${properties.Status}`);
    count(`Linear status ${linear.status}`);
    count('In no Linear project', linear.project ? 0 : 1);
    if (linear.project) count(`Linear project ${linear.project}`);
    if (linear.milestone) count(`Milestone ${linear.milestone}`);
    count('Comments and replies', linear.comments);
    count('Status changes', linear.moves);
    count('Blocked-by relations', relations.blockedBy.length);
    count('Parent relations', relations.parent ? 1 : 0);
    // Each is on both tickets, and counts once.
    count('Related relations', linear.related.length / 2);
    count('Duplicate-of relations', linear.duplicateOf ? 1 : 0);
    count('Tickets with a linked pull request', linear.pullRequests ? 1 : 0);
    count('Tickets with a file stored in Linear', files.length ? 1 : 0);
    for (const label of linear.labels) count(`Label ${label}`);
  }
  for (const { team, linearProjects } of projects) add(out, 'Linear projects', team, linearProjects);
  return out;
}

const cell = (value) => String(value ?? '').replaceAll('|', '\\|').replace(/\s+/g, ' ');
const row = (...cells) => `| ${cells.map(cell).join(' | ')} |`;
const table = (heads, rows) => [row(...heads), `|${' --- |'.repeat(heads.length)}`, ...rows].join('\n');
const list = (items) => (items.length ? items.map((item) => `- ${item}`).join('\n') : 'None.');

function totalRows(now, baseline = {}) {
  const rows = [];
  for (const name of new Set([...Object.keys(now), ...Object.keys(baseline)])) {
    const teams = new Set([...Object.keys(now[name] ?? {}), ...Object.keys(baseline[name] ?? {})]);
    for (const team of teams) {
      const count = now[name]?.[team] ?? 0;
      const before = baseline[name] ? baseline[name][team] ?? 0 : null;
      rows.push({ name, team, before, count, change: before === null ? null : count - before });
    }
  }
  const rank = ({ change }) => (change ? 0 : change === null ? 2 : 1);
  return rows.sort((a, b) => rank(a) - rank(b))
    .map(({ name, team, before, count, change }) => row(name, team, before ?? '-', count, change === null ? '-' : change > 0 ? `+${change}` : change));
}

function suggestion({ linear }, rules) {
  const found = {};
  for (const label of linear.labels) for (const [name, value] of Object.entries(rules.suggest?.[label] ?? {})) (found[name] ??= new Set()).add(value);
  const show = (name) => (found[name] ? [...found[name]].join(' or ') : 'none');
  return `suggested Route ${show('Route')}, Runner ${show('Runner')}`;
}

/** Open tickets that were authorized or queued in Linear. */
export const requeued = ({ tickets }, rules) => tickets.filter(({ linear }) => linear.open
  && (rules.requeue?.statuses?.includes(linear.status) || linear.labels.some((label) => rules.requeue?.labels?.includes(label))));

/** The options that the run needs in Notion. It adds none. */
export function optionsUsed({ tickets, projects }) {
  const out = { Repo: new Set(projects.map(({ repo }) => repo)) };
  for (const { properties } of tickets) {
    for (const name of ['Status', 'Type', 'Priority', 'Source', 'Workstream']) if (properties[name]) (out[name] ??= new Set()).add(properties[name]);
  }
  return Object.fromEntries(Object.entries(out).map(([name, values]) => [name, [...values].sort()]));
}

export function reportText(record, rules) {
  const { tickets, projects, problems, dropped } = record;
  const again = requeued(record, rules);
  const filed = tickets.filter(({ files }) => files.length);
  const changes = tickets.flatMap(({ linearId, changes: list_ }) => list_.map((change) => ({ linearId, ...change })));
  const relation = (name, value) => (value?.length ? `${name} ${[].concat(value).join(', ')}` : '');
  const parts = [
    '# Dry run', `Linear was read between ${record.read?.from} and ${record.read?.to}. Nothing was created. ${tickets.length} ticket(s) would be.`,
    `## Without a rule (${problems.length})`,
    problems.length ? 'The dry run stops here. The owner settles each one, and it is made again.' : 'None.',
    ...Object.entries(by(problems, ({ kind }) => kind)).map(([kind, items]) => `### ${kind} (${items.length})\n\n${
      list(Object.entries(by(items, ({ what }) => what)).map(([what, same]) => `${what}. ${same.length} time(s), in: ${[...new Set(same.map(({ where }) => where))].join(', ')}`))}`),
    `## Re-authorization list (${again.length} tickets)`, 'Authorized or queued in Linear. The run authorizes none of them. The values are for the owner to set.',
    list(again.map((ticket) => `${ticket.linearId}: ${ticket.linear.status} in Linear; ${suggestion(ticket, rules)}`)),
    `## Files stored in Linear (${filed.length} tickets)`, list(filed.map(({ linearId, files }) => `${linearId}: ${files.join(', ')}`)),
    '## Options that have to be there', list(Object.entries(optionsUsed(record)).map(([name, values]) => `**${name}:** ${values.join(', ')}`)),
    '## Dropped', list(Object.entries(dropped).filter(([, count]) => count).map(([name, count]) => (name === 'project.updates' ? `${count} project update(s)` : `${name}: on ${count}`))),
    'Not read from Linear at all:', list(NOT_READ),
    '## Projects', table(['Linear team', 'Name', 'Repo', 'Row', 'From Linear section'], projects
      .map(({ team, name, repo, page, linearProjects }) => row(team, name, repo, page ? 'exists' : 'new', linearProjects ? `${linearProjects} Linear project(s)` : 'none'))),
    '## Totals', table(['What', 'Team', 'Baseline', 'Now', 'Difference'], totalRows(totals(record), rules.baseline)),
    '## Tickets', table(
      ['Linear ID', 'Project', 'Status', 'Priority', 'Type', 'Workstream', 'Source', 'Linear created', 'Linear closed', 'PR', 'Relations', 'For the owner to set'],
      tickets.map((ticket) => {
        const { linearId, team, properties: p, relations, linear } = ticket;
        return row(linearId, projects.find((project) => project.team === team)?.name, p.Status, p.Priority, p.Type, p.Workstream, p.Source, p['Linear created'], p['Linear closed'], p.PR, [
          relation('parent', relations.parent && [relations.parent]), relation('blocked by', relations.blockedBy), relation('related', linear.related), relation('duplicate of', linear.duplicateOf && [linear.duplicateOf]),
        ].filter(Boolean).join('; '), linear.open ? suggestion(ticket, rules) : '');
      }),
    ),
    `## Text that the rules changed (${changes.length} passages)`,
    ...changes.map(({ linearId, before, after }) => `${linearId}\n\n~~~~~~text\n${before}\n~~~~~~\n\n~~~~~~text\n${after}\n~~~~~~`),
  ];
  return `${parts.filter(Boolean).join('\n\n')}\n`;
}
