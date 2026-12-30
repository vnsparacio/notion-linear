// The run: project rows, their "From Linear" sections, tickets, relations, and
// the check that nothing else in Notion changed (F31). It works from a record
// that the owner approved. Steps and rules: docs/migration-plan.md, "Order of
// operations".
import { existsSync, readFileSync } from 'node:fs';
import { compareTexts } from './compare.mjs';
import {
  GATE, OWN, RELATIONS, Stop, createRows, equalValue, findRows, fromNotion, readMarkdown, requireReach, sameId, setRelations, splitPage, steady, toNotion, withProperties, writeSection,
} from './notion.mjs';

const source = (client, id) => client.request('GET', `/v1/data_sources/${id}`);
const queryRows = (client, id, names, filter) => client.list('POST', withProperties(`/v1/data_sources/${id}/query`, names), { archive_status: 'all', ...(filter && { filter }) });

// The property under which Notion's GitHub connection relates its pages to Tickets.
const CONNECTION = 'GitHub Pull Requests';

// --- what Projects holds, before and after -------------------------------

// Notion works these out by itself, or they are the other end of `Project`.
const byNotion = (type) => /^(formula|rollup|unique_id|button|created_|last_edited_)/.test(type);
const isOtherEnd = (config, tickets) => config?.type === 'relation' && !!config.relation?.data_source_id
  && sameId(config.relation.data_source_id, tickets) && config.relation.dual_property?.synced_property_name === 'Project';

function schemaOf({ properties }) {
  return Object.fromEntries(Object.entries(properties).map(([name, property]) => {
    const { options, groups, ...config } = property[property.type] ?? {};
    return [name, { type: property.type, config, ...(options && { options: options.map((option) => option.name) }) }];
  }));
}

// Text with its formatting and links, so that a change to one of them shows too.
async function valueOf(client, page, name) {
  const property = page.properties[name];
  if (!['title', 'rich_text'].includes(property.type)) return fromNotion(client, page, name);
  const parts = property[property.type].map(({ plain_text: text, href, annotations }) => ({ text, href: href ?? null, annotations: annotations ?? null }));
  if (!parts.length) return null;
  return parts.some(({ href, annotations }) => href || Object.values(annotations ?? {}).some((mark) => mark && mark !== 'default')) ? parts : parts.map(({ text }) => text).join('');
}

async function childPages(client, id) {
  const out = [];
  for (const block of await client.list('GET', `/v1/blocks/${id}/children`)) {
    if (['child_page', 'child_database'].includes(block.type)) out.push(block.id);
    else if (block.has_children) out.push(...await childPages(client, block.id));
  }
  return out;
}

async function projectRow(client, config, page, schema) {
  const properties = {};
  for (const [name, { type }] of Object.entries(page.properties)) {
    if (!byNotion(type) && !isOtherEnd(schema[name], config.tickets)) properties[name] = { type, value: await valueOf(client, page, name) };
  }
  return { id: page.id, name: await fromNotion(client, page, 'Name') ?? '(no name)', properties, body: steady(await readMarkdown(client, page.id)), children: await childPages(client, page.id) };
}

/** Projects with its pages, both schemas, and the list of what the token reaches. */
export async function takeSnapshot(client, config) {
  const titleOf = (item) => (item.title ?? Object.values(item.properties ?? {}).find(({ type }) => type === 'title')?.title ?? []).map((part) => part.plain_text).join('') || '(no title)';
  const reached = (await client.list('POST', '/v1/search')).map((item) => ({ type: item.object, id: item.id, source: item.parent?.data_source_id ?? null, title: titleOf(item) }));
  const [tickets, projects] = [await source(client, config.tickets), await source(client, config.projects)];
  const relation = Object.fromEntries(Object.entries(projects.properties).map(([name, property]) => [name, { type: property.type, relation: property.relation }]));
  const rows = [];
  for (const page of await queryRows(client, config.projects, Object.keys(projects.properties))) if (!page.in_trash) rows.push(await projectRow(client, config, page, relation));
  const connection = tickets.properties[CONNECTION]?.relation?.data_source_id ?? null;
  return { at: new Date().toISOString(), reached, connection, schemas: { tickets: schemaOf(tickets), projects: schemaOf(projects) }, projects: rows };
}

function schemaFaults(name, before, after) {
  const out = [];
  for (const property of new Set([...Object.keys(before), ...Object.keys(after)])) {
    const [old, now] = [before[property], after[property]];
    if (!old || !now) out.push(`${name}: the property "${property}" is ${old ? 'gone' : 'new'}`);
    else {
      const extra = (now.options ?? []).filter((option) => !old.options?.includes(option));
      const lost = (old.options ?? []).filter((option) => !now.options?.includes(option));
      if (extra.length || lost.length) out.push(`${name}: the options of "${property}" changed: ${[...extra.map((option) => `new "${option}"`), ...lost.map((option) => `gone "${option}"`)].join(', ')}`);
      else if (old.type !== now.type || JSON.stringify(old.config) !== JSON.stringify(now.config)) out.push(`${name}: the property "${property}" is set up in another way`);
    }
  }
  return out;
}

/**
 * F31: two snapshots and the approved record. -> a line for each difference that
 * the record does not account for. Search is not a complete inventory, by
 * Notion's own words, so a page elsewhere can be missed: the token's own access
 * is the other half of that. A new page of Notion's GitHub connection is no
 * fault: its line goes to `connection`.
 */
export function checkProjects(before, after, record, journal, config, { hide, connection = [] } = {}) {
  const faults = [...schemaFaults('Tickets', before.schemas.tickets, after.schemas.tickets), ...schemaFaults('Projects', before.schemas.projects, after.schemas.projects)];
  const planned = record.projects.map((project) => ({ ...project, id: project.page ?? journal.projects?.[project.team]?.page }));
  const same = (value, other) => JSON.stringify(value) === JSON.stringify(other);
  const find = (list, id) => list.find((item) => sameId(item.id, id));

  for (const old of before.projects) if (!find(after.projects, old.id)) faults.push(`The project row "${old.name}" is gone`);
  for (const { id, name } of planned) if (id && !find(before.projects, id) && !find(after.projects, id)) faults.push(`The project row "${name}" is not there`);
  for (const now of after.projects) {
    const old = find(before.projects, now.id);
    const plan = planned.find(({ id }) => id && sameId(id, now.id));
    const name = old?.name ?? plan?.name ?? now.name;
    if (!old && (!plan || plan.page)) {
      faults.push(`The project row "${now.name}" is new, and not in the record`);
      continue;
    }
    for (const [property, { type, value }] of Object.entries(now.properties)) {
      // The properties that were added are named above already.
      if (old && !old.properties[property]) continue;
      const want = old ? old.properties[property].value : { Name: plan.name, Repo: plan.repo }[property] ?? (type === 'status' ? after.schemas.projects[property]?.config.default_option ?? null : null);
      if (!same(value, want)) faults.push(`${name}: the property ${property} is ${JSON.stringify(value)}, not ${JSON.stringify(want)}`);
    }
    const pages = now.children.filter((id) => !old?.children.includes(id));
    if (pages.length) faults.push(`${name}: ${pages.length} new child page(s): ${pages.join(', ')}`);

    const [had, has] = [splitPage(old?.body ?? ''), splitPage(now.body)];
    if (!plan?.section) {
      if (has.section !== null && had.section === null) faults.push(`${name}: a "From Linear" section the record does not have`);
      else if (now.body !== (old?.body ?? '')) faults.push(`${name}: the text outside a "From Linear" section changed`);
      continue;
    }
    const content = has.section === null || has.rest === null ? { reason: 'it is missing, or there twice' } : compareTexts(plan.section, has.section, { hide }).content;
    if (content) faults.push(`${name}: the "From Linear" section is not as recorded: ${content.reason}`);
    else if (has.rest !== had.rest) faults.push(`${name}: the text outside the "From Linear" section changed`);
  }

  const known = [...Object.values(journal.rows), ...Object.values(journal.replaced ?? {}).flat(), ...planned.map(({ id }) => id), config.tickets, config.projects].filter(Boolean);
  for (const { type, id, source: parent, title } of after.reached) {
    if (find(before.reached, id) || known.some((other) => sameId(other, id)) || find(after.projects, id)) continue;
    const line = `${type} ${id} "${title}"`;
    if (type === 'page' && parent && after.connection && sameId(parent, after.connection)) connection.push(line);
    else faults.push(`New, and not in the record: ${line}`);
  }
  return faults;
}

// --- project rows ----------------------------------------------------------

const namesakes = async (client, config, name) => (await queryRows(client, config.projects, ['Name'], { property: 'Name', title: { equals: name } })).filter((row) => !row.in_trash);
const taken = (name) => new Stop(`A project row named "${name}" is there already, and the run has no note of making it. `
  + 'It may be the owner\'s, or one that a stopped run made. The run creates no second one: the owner looks at it, and renames it or moves it to the trash.');

/** Everything about Projects that can stop the run before its first write. */
async function checkPlan(client, config, record, journal, schema) {
  for (const { team, name, repo, page } of record.projects) {
    if (page) {
      const row = await client.request('GET', `/v1/pages/${page}`);
      const stop = (what) => { throw new Stop(`The project row of team ${team}: ${what}. Nothing was written.`); };
      if (row.in_trash || !sameId(row.parent?.data_source_id, config.projects)) stop('it is not in Projects');
      for (const [property, want] of [['Name', name], ['Repo', repo]]) {
        const have = await fromNotion(client, row, property);
        if (have !== want) stop(`${property} is ${JSON.stringify(have)}, and the record has ${JSON.stringify(want)}`);
      }
    } else {
      toNotion({ Name: name, Repo: repo }, schema, 'Projects');
      if (!journal.projects[team] && journal.pendingProject !== team && (await namesakes(client, config, name)).length) throw taken(name);
    }
  }
}

/** -> { created, written, pages: { <team>: <page id> } } */
async function createProjects(client, config, record, journal, schema, say) {
  const result = { created: 0, written: 0, pages: {} };
  for (const project of record.projects) {
    const { team, name, repo, section } = project;
    let id = project.page;
    if (!id) {
      const stop = (what) => { throw new Stop(`The new project row "${name}": ${what}`); };
      if (!journal.projects[team]) {
        // A create with no answer may have worked, and a query can lag behind.
        for (let look = 0; look < (journal.pendingProject === team ? 4 : 1); look++) {
          if (look) await client.wait(10_000);
          if ((await namesakes(client, config, name)).length) throw taken(name);
        }
        journal.pendingProject = team;
        journal.save();
        const row = await client.request('POST', '/v1/pages', {
          parent: { type: 'data_source_id', data_source_id: config.projects }, properties: toNotion({ Name: name, Repo: repo }, schema, 'Projects'),
          // Without this Notion applies none either, by its documentation. A row
          // made by hand gets the database's page template.
          template: { type: 'none' },
        });
        journal.projects[team] = { page: row.id };
        journal.pendingProject = null;
        journal.save();
        result.created++;
      }
      const made = journal.projects[team];
      id = made.page;
      const row = await client.request('GET', `/v1/pages/${id}`);
      if (row.in_trash) stop('it is in the trash');
      const first = !made.checked;
      for (const [property, { type }] of Object.entries(row.properties)) {
        if (byNotion(type) || isOtherEnd(schema[property] && { type, relation: schema[property].relation }, config.tickets)) continue;
        const have = await fromNotion(client, row, property);
        // Notion gives a new row its default status, and nothing else.
        const want = { Name: name, Repo: repo }[property] ?? (type === 'status' ? schema[property]?.status?.default_option ?? null : null);
        if (have !== want) stop(`${property} is ${JSON.stringify(have)}, not ${JSON.stringify(want)}`);
      }
      if (first && steady(await readMarkdown(client, id))) stop('it has text, though none was written. A page template may have been applied');
      made.checked = true;
      journal.save();
    }
    result.pages[team] = id;
    if (section && await writeSection(client, { page: id, section }) === 'written') result.written++;
    say(`Project of team ${team}: ${project.page ? 'the existing row' : 'the new row'}, ${section ? 'with its section' : 'no section'}`);
  }
  return result;
}

// --- tickets that the owner named --------------------------------------------

/** For each name: the old page is noted as replaced, so that the run makes a new one. */
async function takeAgain(client, record, journal, again) {
  const old = [];
  for (const linearId of again) {
    const stop = (what) => { throw new Stop(`${linearId}: ${what}. Nothing was written.`); };
    if (!record.tickets.some((ticket) => ticket.linearId === linearId)) stop('it was named to be created again, but it is not in the record');
    const page = journal.rows[linearId];
    // Noted by a start that was stopped before it made the new row.
    if (!page && journal.replaced[linearId]) continue;
    if (!page) stop('it was named to be created again, but the run has no note of a row for it');
    if (!(await client.request('GET', `/v1/pages/${page}`)).in_trash) {
      stop('it was named to be created again, but its row is not in the trash. If an earlier start made it again already, start without the name');
    }
    old.push([linearId, page]);
  }
  for (const [linearId, page] of old) {
    (journal.replaced[linearId] ??= []).push(page);
    delete journal.rows[linearId];
  }
  if (old.length) journal.save();
}

// --- after the last write ------------------------------------------------------

/** Every row with a Linear ID against the record. -> { faults, counts } */
export async function verifyRows(client, config, record, journal) {
  let rows = [];
  for (let look = 0; look < 4 && rows.length < record.tickets.length; look++) {
    if (look) await client.wait(10_000);
    rows = (await findRows(client, config, undefined, [...OWN, ...GATE, ...RELATIONS])).filter((row) => !row.in_trash);
  }
  const faults = [];
  const counts = { status: {}, projects: {} };
  const found = new Map();
  for (const row of rows) {
    const linearId = await fromNotion(client, row, 'Linear ID');
    found.set(linearId, [...found.get(linearId) ?? [], row]);
  }
  for (const ticket of record.tickets) {
    const { linearId, relations } = ticket;
    const [row, ...more] = found.get(linearId) ?? [];
    found.delete(linearId);
    if (!row || more.length) {
      faults.push(`${linearId}: ${row ? more.length + 1 : 'no'} row(s) with this Linear ID`);
      continue;
    }
    const want = {
      ...ticket.properties, Parent: relations.parent ? [journal.rows[relations.parent]] : null,
      'Blocked by': relations.blockedBy.length ? relations.blockedBy.map((other) => journal.rows[other]) : null,
    };
    for (const name of [...OWN, ...GATE, ...RELATIONS]) {
      const have = await fromNotion(client, row, name);
      if (!equalValue(name, want[name] ?? null, have)) faults.push(`${linearId}: the property ${name} is not as recorded`);
    }
    const project = record.projects.find(({ team }) => team === ticket.team).name;
    counts.projects[project] = (counts.projects[project] ?? 0) + 1;
    counts.status[ticket.properties.Status] = (counts.status[ticket.properties.Status] ?? 0) + 1;
  }
  for (const linearId of found.keys()) faults.push(`${linearId}: a row with a Linear ID that is not in the record`);
  return { faults, counts };
}

/**
 * journal: { rows, projects, replaced, pending, pendingProject, save() }.
 * files: { before: <path of the first snapshot>, save(path, value) }.
 * again: the Linear IDs whose trashed rows the owner wants created again.
 */
export async function runMigration(client, config, record, journal, { again = [], files, say = () => {} } = {}) {
  if (record.kind !== 'run') throw new Stop('This record is not for the run.');
  await requireReach(client, config);
  const [tickets, projects] = [await source(client, config.tickets), await source(client, config.projects)];
  for (const name of [...OWN, ...GATE, ...RELATIONS]) if (!tickets.properties[name]) throw new Stop(`Tickets has no property "${name}". The owner adds it first.`);
  // Every value is checked against the options before the first write: Notion
  // would add a missing one by itself.
  for (const { properties } of record.tickets) toNotion(properties, tickets.properties);
  await checkPlan(client, config, record, journal, projects.properties);
  if (!existsSync(files.before) && (Object.keys(journal.rows).length || Object.keys(journal.projects).length || journal.pendingProject)) {
    throw new Stop('The run has started before, but the copy of Projects from before its first write is gone. Without it nothing can show what changed. Nothing was written.');
  }
  await takeAgain(client, record, journal, again);
  // A restart keeps the first copy.
  if (!existsSync(files.before)) files.save(files.before, await takeSnapshot(client, config));

  const made = await createProjects(client, config, record, journal, projects.properties, say);
  const ready = { ...record, tickets: record.tickets.map((ticket) => ({ ...ticket, properties: { ...ticket.properties, Project: [made.pages[ticket.team]] } })) };
  const rows = await createRows(client, config, ready, journal, { say });
  const relations = await setRelations(client, ready, journal);
  const { faults, counts } = await verifyRows(client, config, ready, journal);
  const before = JSON.parse(readFileSync(files.before, 'utf8'));
  const connection = [];
  const projectFaults = checkProjects(before, await takeSnapshot(client, config), record, journal, config, { hide: client.hide, connection });
  return { ...rows, relations, projects: made, counts, connection, faults: [...faults, ...projectFaults] };
}
