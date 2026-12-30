// Everything the migration says to Notion: the token, the requests, what the
// token reaches, creating and comparing rows, the "From Linear" section, undo.
// Steps and rules: docs/migration-plan.md.
import { lstatSync, readFileSync } from 'node:fs';
import { setTimeout as sleep } from 'node:timers/promises';
import { parseBlocks } from './body.mjs';
import { compareTexts } from './compare.mjs';
import { FROM_LINEAR, whyNotKeep } from './record.mjs';

const VERSION = '2026-12-01';
const NOTION = 'https://api.notion.com';
// The gate belongs to the owner. The run never writes these.
export const GATE = ['Authorized', 'Runner', 'Route', 'Assignee'];
// Set from the record, or empty if the record has no value.
export const OWN = ['Title', 'Linear ID', 'Status', 'Project', 'Type', 'Priority', 'Source', 'Workstream', 'Linear created', 'Linear closed', 'PR'];
export const RELATIONS = ['Parent', 'Blocked by'];

/** A stop the plan asks for, as opposed to a fault. */
export class Stop extends Error {}

export const bare = (id) => String(id).replaceAll('-', '').toLowerCase();
export const sameId = (a, b) => bare(a) === bare(b);

// From API version 2026-12-01, a query gives only the title of each page unless
// the address names more properties.
export const withProperties = (path, names) => `${path}?${names.map((name) => `filter_properties=${encodeURIComponent(name)}`).join('&')}`;

// --- token and requests ------------------------------------------------

/** The only way in for the token: the path of a regular, private, ignored file. */
export function readToken(path) {
  let file;
  try {
    file = lstatSync(path);
  } catch {
    throw new Stop('There is no file at the path given for the token.');
  }
  // A pipe or /dev/stdin would be a way to hand over the value itself.
  if (!file.isFile()) throw new Stop('The path given for the token is not a regular file.');
  if (file.mode & 0o077) throw new Stop('Other users of this computer can read the token file. Run chmod 600 on it.');
  const reason = whyNotKeep(path);
  if (reason) throw new Stop(`The token file cannot be used: ${reason}.`);
  const token = readFileSync(path, 'utf8').trim();
  if (!token || /[^\x21-\x7e]/.test(token)) throw new Stop('The token file does not hold one token and nothing else.');
  return token;
}

export function createClient({ token, base = NOTION, wait = sleep }) {
  const local = /^http:\/\/(127\.0\.0\.1|\[::1\]):\d+$/.test(base);
  if (base !== NOTION && !local) throw new Stop('Requests go to Notion or to a stand-in on this computer, nowhere else.');
  if (local && !token.startsWith('ntn_invented_')) throw new Stop('A stand-in gets invented tokens only.');
  const hide = (text) => String(text).replaceAll(token, '[token]');
  // Notion can quote a text that was cut, and with it only a part of the token.
  const hideParts = (text) => {
    let out = hide(text);
    for (let length = token.length - 1; length >= 4; length--) {
      for (let at = 0; at + length <= token.length; at++) out = out.replaceAll(token.slice(at, at + length), '[token]');
    }
    return out;
  };

  async function request(method, path, body) {
    for (let attempt = 1; ; attempt++) {
      let response;
      let text;
      try {
        response = await fetch(base + path, {
          method,
          redirect: 'error',
          headers: { Authorization: `Bearer ${token}`, 'Notion-Version': VERSION, ...(body && { 'Content-Type': 'application/json' }) },
          body: body && JSON.stringify(body),
          signal: AbortSignal.timeout(120_000),
        });
        text = await response.text();
      } catch (error) {
        const why = error.cause?.code ?? error.name;
        if (method === 'GET' && attempt < 4) {
          await wait(1000 * attempt);
          continue;
        }
        throw new Error(hide(`${method} ${path}: no answer from Notion (${why})`));
      }
      let data = null;
      try {
        data = JSON.parse(text);
      } catch { /* reported below */ }
      if (response.ok && data) return data;
      const { status } = response;
      // Notion did not act on a 429 or 529. After another failure a write may
      // have been saved all the same, so only reads are repeated.
      const again = (status === 429 && data?.code !== 'public_api_request_blocked') || status === 529 || (status >= 500 && method === 'GET');
      if (again && attempt < 6) {
        await wait(1000 * (Number(response.headers.get('retry-after')) || 2 ** attempt));
        continue;
      }
      const message = hideParts(data?.message ?? 'with something that is not JSON');
      const error = new Error(hide(`${method} ${path}: Notion answered ${status} ${data?.code ?? ''} ${message}`));
      error.status = status;
      throw error;
    }
  }

  async function list(method, path, body = {}) {
    const results = [];
    let cursor;
    do {
      const next = cursor ? { start_cursor: cursor } : {};
      const page = method === 'GET'
        ? await request('GET', `${path}?${new URLSearchParams({ page_size: '100', ...next })}`)
        : await request(method, path, { page_size: 100, ...body, ...next });
      if (page.request_status?.type === 'incomplete') throw new Stop('Notion did not give the whole list, so it proves nothing.');
      results.push(...page.results);
      cursor = page.has_more ? page.next_cursor : null;
    } while (cursor);
    return results;
  }

  return { request, list, hide, wait };
}

/** One read, after the owner has revoked the token (F23). */
export async function isRefused(client) {
  try {
    await client.request('GET', '/v1/users/me');
    return false;
  } catch (error) {
    if (error.status === 401) return true;
    throw error;
  }
}

// --- what the token reaches ---------------------------------------------

/**
 * config: { tickets, projects }, the ids of the two data sources.
 * -> { missing: [name], inside: <count>, outside: [{ type, id, title }] }
 */
export async function reach(client, config) {
  const allowed = new Set();
  const missing = [];
  for (const name of ['tickets', 'projects']) {
    try {
      const source = await client.request('GET', `/v1/data_sources/${config[name]}`);
      allowed.add(bare(config[name]));
      if (source.parent?.database_id) allowed.add(bare(source.parent.database_id));
    } catch (error) {
      if (![403, 404].includes(error.status)) throw error;
      missing.push(name);
    }
  }
  const known = new Map();
  const isInside = async (type, id) => {
    if (!id) return false;
    const key = bare(id);
    if (allowed.has(key)) return true;
    if (!known.has(key)) {
      // Set first, so that a loop in the answers ends.
      known.set(key, false);
      const path = { page_id: 'pages', block_id: 'blocks', database_id: 'databases', data_source_id: 'data_sources' }[type];
      let parent = null;
      try {
        if (path) ({ parent } = await client.request('GET', `/v1/${path}/${id}`));
      } catch (error) {
        if (![403, 404].includes(error.status)) throw error;
      }
      known.set(key, await isParentInside(parent));
    }
    return known.get(key);
  };
  const isParentInside = (parent) => (parent ? isInside(parent.type, parent[parent.type]) : false);

  let inside = 0;
  const outside = [];
  for (const item of await client.list('POST', '/v1/search')) {
    if (allowed.has(bare(item.id)) || await isParentInside(item.parent)) inside++;
    else {
      const title = item.title ?? Object.values(item.properties ?? {}).find((property) => property.type === 'title')?.title ?? [];
      outside.push({ type: item.object, id: item.id, title: title.map((part) => part.plain_text).join('') || '(no title)' });
    }
  }
  return { missing, inside, outside };
}

/** Before the first write: refuses if the token reaches anything else (F21). */
export async function requireReach(client, config) {
  const { missing, outside } = await reach(client, config);
  if (missing.length) throw new Stop(`The token does not reach ${missing.join(' and ')}. Nothing was written.`);
  if (outside.length) throw new Stop(`The token reaches ${outside.length} thing(s) outside Tickets and Projects. Nothing was written.`);
}

// --- properties ----------------------------------------------------------

export function toNotion(properties, schema, database = 'Tickets') {
  const out = {};
  for (const [name, value] of Object.entries(properties)) {
    if (GATE.includes(name)) throw new Error(`the run never sets ${name}`);
    if (name === 'Status' && value === 'Ready for Agent') throw new Error('the run never uses Ready for Agent');
    const type = schema[name]?.type;
    if (!type) throw new Stop(`${database} has no property "${name}". The owner adds it first.`);
    const options = schema[name][type]?.options;
    if (options && !options.some((option) => option.name === value)) throw new Stop(`"${name}" in ${database} has no option "${value}". The owner adds it first.`);
    const text = [{ type: 'text', text: { content: String(value) } }];
    out[name] = {
      title: { title: text }, rich_text: { rich_text: text }, url: { url: value }, date: { date: { start: value } },
      select: { select: { name: value } }, status: { status: { name: value } }, relation: { relation: [].concat(value).map((id) => ({ id })) },
    }[type];
    if (!out[name]) throw new Stop(`"${name}" has the type ${type}, which the run cannot write.`);
  }
  return out;
}

export async function fromNotion(client, page, name) {
  const property = page.properties[name];
  if (!property) return null;
  const value = property[property.type];
  switch (property.type) {
    case 'title': case 'rich_text': return value.map((part) => part.plain_text).join('') || null;
    case 'select': case 'status': return value?.name ?? null;
    case 'date': return value?.start ?? null;
    case 'relation': {
      const items = property.has_more
        // Notion gives the id URL-encoded, so it goes into the address as it is.
        ? (await client.list('GET', `/v1/pages/${page.id}/properties/${property.id}`)).map((item) => item.relation)
        : value;
      return items.length ? items.map((item) => bare(item.id)).sort() : null;
    }
    case 'people': case 'files': case 'multi_select': return value.length ? value : null;
    case 'checkbox': return value || null;
    default: return value ?? null;
  }
}

export function equalValue(name, want, have) {
  if (want === null || want === undefined || have === null) return (want ?? null) === have;
  if (name.startsWith('Linear c')) return Math.floor(Date.parse(want) / 60_000) === Math.floor(Date.parse(have) / 60_000);
  if (Array.isArray(have)) return JSON.stringify([].concat(want).map(bare).sort()) === JSON.stringify(have);
  return want === have;
}

// --- rows ----------------------------------------------------------------

/** `names` are the properties the caller reads from the rows. */
export const findRows = (client, config, linearId, names = ['Linear ID']) => client.list('POST', withProperties(`/v1/data_sources/${config.tickets}/query`, names), {
  // A row somebody archived still counts, or a restart would make it twice. A
  // row in the trash is left out, by Notion's documentation.
  archive_status: 'all',
  filter: { property: 'Linear ID', rich_text: linearId ? { equals: linearId } : { is_not_empty: true } },
});

export async function readMarkdown(client, id) {
  const page = await client.request('GET', `/v1/pages/${id}/markdown?markdown_version=v2`);
  if (page.truncated || page.unknown_block_ids?.length) throw new Stop(`Notion did not return the whole page ${id}.`);
  return page.markdown;
}

/** Reads a row back and compares it. -> { formatting, extra } or a Stop. */
async function checkRow(client, config, ticket, id) {
  const page = await client.request('GET', `/v1/pages/${id}`);
  const stop = (what) => { throw new Stop(`${ticket.linearId}: ${what}`); };
  if (page.in_trash) stop('the row is in the trash');
  if (!sameId(page.parent?.data_source_id, config.tickets)) stop('the row is not in Tickets');
  for (const name of [...OWN, ...GATE]) {
    const have = await fromNotion(client, page, name);
    const want = ticket.properties[name] ?? null;
    if (!equalValue(name, want, have)) stop(`the property ${name} differs: recorded ${JSON.stringify(want)}, found ${JSON.stringify(have)}`);
  }
  const { content, formatting } = compareTexts(ticket.body, await readMarkdown(client, id), client);
  if (content) {
    stop(`${content.reason}, at line ${content.line} of the recorded body. Recorded: "${content.expected}". Found: "${content.actual}"`);
  }
  // Something other than the run filled these, such as a connection that reacts to PR.
  const extra = [];
  for (const [name, property] of Object.entries(page.properties)) {
    if ([...OWN, ...RELATIONS, 'Sub-tickets', 'Blocking'].includes(name)) continue;
    if (/^(formula|rollup|unique_id|created_|last_edited_|button)/.test(property.type)) continue;
    if (await fromNotion(client, page, name) !== null) extra.push(name);
  }
  return { formatting, extra };
}

/**
 * Creates each row, reads it back and compares it before the next (F24).
 * A row in the trash stops the run. The trial makes a new one instead, because
 * the rows of a trial that was undone are there.
 * journal: { rows: { <Linear id>: <page id> }, replaced, pending, save() }. replaced
 * holds the pages, by Linear id, that the owner trashed and asked to have made again.
 */
export async function createRows(client, config, record, journal, { say = () => {} } = {}) {
  const { properties: schema } = await client.request('GET', `/v1/data_sources/${config.tickets}`);
  // Every value is checked against the database before the first row is made.
  const values = record.tickets.map((ticket) => toNotion(ticket.properties, schema));
  const result = { created: 0, found: 0, formatting: [], extra: [] };
  const counts = (row) => record.kind !== 'trial' || !row.in_trash;
  const find = async (linearId) => {
    const replaced = journal.replaced?.[linearId] ?? [];
    const rows = (await findRows(client, config, linearId)).filter((row) => counts(row) && !replaced.some((page) => sameId(page, row.id)));
    const made = journal.rows[linearId];
    if (rows.length || !made) return rows;
    // A query can lag behind, and does not show the trash.
    return [await client.request('GET', `/v1/pages/${made}`)].filter(counts);
  };
  for (const [index, ticket] of record.tickets.entries()) {
    const { linearId } = ticket;
    try {
      let rows = await find(linearId);
      // A create with no answer may have worked, and a query can lag behind.
      for (let look = 0; !rows.length && journal.pending === linearId && look < 3; look++) {
        await client.wait(10_000);
        rows = await find(linearId);
      }
      if (rows.length > 1) throw new Stop(`${linearId}: ${rows.length} rows have this Linear ID. The run does not pick one.`);
      let id = rows[0]?.id;
      if (id) result.found++;
      else {
        journal.pending = linearId;
        journal.save();
        ({ id } = await client.request('POST', '/v1/pages', {
          parent: { type: 'data_source_id', data_source_id: config.tickets },
          properties: values[index],
          markdown: ticket.body,
          markdown_version: 'v2',
        }));
        result.created++;
      }
      journal.rows[linearId] = id;
      // Another ticket's create may still be without an answer.
      if (journal.pending === linearId) journal.pending = null;
      journal.save();
      const { formatting, extra } = await checkRow(client, config, ticket, id);
      result.formatting.push(...formatting.map((difference) => ({ linearId, ...difference })));
      if (extra.length) result.extra.push({ linearId, properties: extra });
      say(`${linearId}: ${rows.length ? 'was there' : 'created'} and compared${formatting.length ? `, ${formatting.length} formatting difference(s)` : ''}`);
    } catch (error) {
      const left = record.tickets.length - index - 1;
      error.message += `\n${result.created} row(s) created now, ${result.found} found from before, ${left} not reached.`;
      error.result = result;
      throw error;
    }
  }
  return result;
}

/** Only when every row exists: `Parent` and `Blocked by`, each read back. */
export async function setRelations(client, record, journal) {
  let count = 0;
  for (const { linearId, relations } of record.tickets) {
    const wanted = { Parent: relations.parent ? [relations.parent] : [], 'Blocked by': relations.blockedBy };
    const properties = {};
    for (const [name, others] of Object.entries(wanted)) {
      if (!others.length) continue;
      const ids = others.map((other) => journal.rows[other]);
      if (ids.includes(undefined)) throw new Stop(`${linearId}: ${name} names a ticket that has no row.`);
      properties[name] = { relation: ids.map((id) => ({ id })) };
      count += ids.length;
    }
    if (!Object.keys(properties).length) continue;
    await client.request('PATCH', `/v1/pages/${journal.rows[linearId]}`, { properties });
    const page = await client.request('GET', `/v1/pages/${journal.rows[linearId]}`);
    for (const [name, { relation }] of Object.entries(properties)) {
      if (!equalValue(name, relation.map(({ id }) => id), await fromNotion(client, page, name))) throw new Stop(`${linearId}: ${name} reads back different.`);
    }
  }
  return count;
}

/**
 * Trashes the rows of this record. A row with another Linear ID is left and
 * reported, and a row with none is never looked at.
 */
export async function undoRows(client, config, record) {
  const ours = new Set(record.tickets.map((ticket) => ticket.linearId));
  const rows = [];
  const others = [];
  for (const { id } of await findRows(client, config)) {
    const page = await client.request('GET', `/v1/pages/${id}`);
    if (page.in_trash) continue;
    const linearId = await fromNotion(client, page, 'Linear ID');
    if (!sameId(page.parent?.data_source_id, config.tickets) || !linearId) continue;
    if (!ours.has(linearId)) others.push(linearId);
    else if (await fromNotion(client, page, 'Authorized')) throw new Stop(`${linearId} is authorized, so work may have been done on it. Nothing was trashed.`);
    else rows.push(id);
  }
  for (const id of rows) {
    const page = await client.request('PATCH', `/v1/pages/${id}`, { in_trash: true });
    if (!page.in_trash) throw new Stop(`The row ${id} is not in the trash.`);
  }
  return { trashed: rows.length, others };
}

// --- the "From Linear" section -------------------------------------------

// Notion signs the address of an uploaded file anew on each read.
export const steady = (text) => text.replace(/\?X-Amz-[^\s)">]*/g, '').replace(/\n{3,}/g, '\n\n').trim();

// -> { section: text or null, rest: the page without it }
export function splitPage(markdown) {
  const lines = markdown.split('\n');
  const blocks = parseBlocks(markdown);
  const starts = blocks.filter((block) => block.level === 0 && (block.title ?? block.text ?? '').startsWith(FROM_LINEAR)
    && (block.type === 'section' || block.type.startsWith('heading')));
  if (!starts.length) return { section: null, rest: steady(markdown) };
  if (starts.length > 1) return { section: lines.slice(starts[0].line - 1).join('\n'), rest: null };
  const [start] = starts;
  const end = start.type === 'section'
    ? blocks.slice(blocks.indexOf(start) + 1).find((block) => block.type === 'end' && block.level === 0)?.line ?? lines.length
    : lines.length;
  return {
    section: lines.slice(start.line - 1, end).join('\n'),
    rest: steady([...lines.slice(0, start.line - 1), ...lines.slice(end)].join('\n')),
  };
}

/** Adds the section at the end of a project page, once. -> 'written' | 'there' */
export async function writeSection(client, { page, section }) {
  const before = splitPage(await readMarkdown(client, page));
  const check = (found) => {
    const { content } = compareTexts(section, found, client);
    if (content) {
      throw new Stop(`The project page ${page}: ${content.reason}, at line ${content.line} of the recorded section. `
        + `Recorded: "${content.expected}". Found: "${content.actual}". Move anything worth keeping, delete the whole section, and start again.`);
    }
  };
  if (before.section !== null) {
    check(before.section);
    return 'there';
  }
  await client.request('PATCH', `/v1/pages/${page}/markdown`, {
    type: 'insert_content', insert_content: { content: section, position: { type: 'end' } }, markdown_version: 'v2',
  });
  const after = splitPage(await readMarkdown(client, page));
  if (after.section === null) throw new Stop(`The project page ${page}: the section is not there after writing it.`);
  check(after.section);
  if (after.rest !== before.rest) throw new Stop(`The project page ${page}: the text outside the section changed.`);
  return 'written';
}

/** Takes the section off a page that existed before (F30). -> 'none' | 'left' | 'removed' */
export async function removeSection(client, { page, section }) {
  const before = splitPage(await readMarkdown(client, page));
  if (before.section === null) return 'none';
  // The owner's own text may be in it, so the owner decides.
  if (before.rest === null || compareTexts(section, before.section).content) return 'left';
  const blocks = (await client.list('GET', `/v1/blocks/${page}/children`))
    .filter((block) => block[block.type]?.rich_text?.map((part) => part.plain_text).join('') === FROM_LINEAR);
  if (blocks.length !== 1) return 'left';
  await client.request('DELETE', `/v1/blocks/${blocks[0].id}`);
  const after = splitPage(await readMarkdown(client, page));
  if (after.section !== null || after.rest !== before.rest) throw new Stop(`The project page ${page} is not as it was before the run.`);
  return 'removed';
}
