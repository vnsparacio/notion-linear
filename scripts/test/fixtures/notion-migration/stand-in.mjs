// A stand-in for the Notion API, on this computer only. It holds pages in
// memory, answers in the forms Notion was seen to use, and logs every call.
import { createServer } from 'node:http';

const TYPES = {
  Title: 'title', 'Linear ID': 'rich_text', Status: 'status', Project: 'relation', Type: 'select', Priority: 'select', Source: 'select',
  Workstream: 'select', 'Linear created': 'date', 'Linear closed': 'date', PR: 'url', Authorized: 'checkbox', Runner: 'select',
  Route: 'select', Assignee: 'people', Parent: 'relation', 'Blocked by': 'relation', 'Agent status': 'rich_text',
};
const OPTIONS = {
  Status: ['Backlog', 'In Progress', 'Ready for Agent', 'Done', 'Canceled', 'Duplicate'], Type: ['Feature', 'Bug', 'Improvement'],
  Priority: ['Urgent', 'High', 'Medium', 'Low'], Source: ['Human'], Workstream: ['importer'],
};
const EMPTY = { title: [], rich_text: [], relation: [], people: [], checkbox: false };

// What Notion makes of a body, for the forms these tests use.
export function render(markdown) {
  let code = false;
  return markdown.split('\n').map((line) => {
    if (/^\s*```/.test(line)) code = !code;
    if (code || /^\s*```/.test(line)) return line;
    return line.split(/((?<!`)`[^`]+`(?!`))/).map((part, index) => (index % 2 ? `<code>${part.slice(1, -1)}</code>` : part
      .replace(/\*\*(.+?)\*\*/g, '<b>$1</b>'))).join('');
  }).join('\n').replace(/<\/toggle>\n+<toggle/g, '</toggle>\n<toggle');
}

// crash: the connection breaks before the request is acted on. lose: it breaks
// after that, so the answer is lost. lag: { <Linear id>: <number of queries that
// do not show its new row yet> }. queryTrash: queries show rows in the trash,
// which Notion's documentation says they do not.
export async function standIn({ token, damage = {}, search = [], parents = {}, refuse = false, crash, lose, lag = {}, queryTrash = false } = {}) {
  const calls = [];
  const pages = new Map();
  const unseen = new Map();
  let made = 0;
  const properties = (given) => Object.fromEntries(Object.entries(TYPES).map(([name, type]) => {
    const value = given[name]?.[type] ?? EMPTY[type] ?? null;
    return [name, { id: name, type, [type]: ['title', 'rich_text'].includes(type) ? value.map((part) => ({ plain_text: part.text.content })) : value }];
  }));
  const add = (id, page) => {
    pages.set(id, {
      in_trash: false, markdown: '', parent: { type: 'data_source_id', data_source_id: 'tickets-source' }, ...page,
      object: 'page', id, properties: properties(page.properties ?? {}),
    });
    return pages.get(id);
  };
  const idOf = (page) => page.properties['Linear ID'].rich_text.map((part) => part.plain_text).join('');
  const view = ({ markdown, ...page }) => page;
  // Top-level blocks: a collapsed section is one, and so is any other line.
  const sections = (markdown) => [...markdown.matchAll(/<toggle heading="h2">\n([^\n]*)[\s\S]*?\n<\/toggle>\n?/g)];

  function answer(method, path, body) {
    const [, kind, id, part] = path.split('?')[0].match(/^\/v1\/([a-z_]+)(?:\/([^/]+))?(?:\/([a-z_]+))?/);
    if (kind === 'users') return { object: 'user' };
    if (kind === 'search') return { results: search, has_more: false };
    if (kind === 'data_sources' && part === 'query') {
      const { equals } = body.filter.rich_text;
      const results = [...pages.values()].filter((page) => (queryTrash || !page.in_trash) && page.parent.data_source_id === id && (equals ? idOf(page) === equals : idOf(page)))
        .filter((page) => !(unseen.get(page.id) > 0 && unseen.set(page.id, unseen.get(page.id) - 1)));
      return { results: results.map(view), has_more: false };
    }
    if (kind === 'data_sources' && ['tickets-source', 'projects-source'].includes(id)) {
      return {
        id, parent: { type: 'database_id', database_id: id.replace('source', 'database') },
        properties: Object.fromEntries(Object.entries(TYPES).map(([name, type]) => [name, { type, [type]: OPTIONS[name] ? { options: OPTIONS[name].map((option) => ({ name: option })) } : {} }])),
      };
    }
    if (kind === 'pages' && method === 'POST') {
      const page = add(`row-${++made}`, { properties: body.properties, parent: body.parent });
      page.markdown = (damage[idOf(page)] ?? ((text) => text))(render(body.markdown));
      unseen.set(page.id, lag[idOf(page)] ?? 0);
      return view(page);
    }
    if (kind === 'blocks' && part === 'children') {
      const results = sections(pages.get(id).markdown).map(([, title], index) => ({ id: `${id}.${index}`, type: 'heading_2', heading_2: { rich_text: [{ plain_text: title }] } }));
      return { results, has_more: false };
    }
    if (kind === 'blocks' && method === 'DELETE') {
      const [page, index] = id.split('.');
      const [whole] = sections(pages.get(page).markdown)[index];
      pages.get(page).markdown = pages.get(page).markdown.replace(whole, '');
      return { id };
    }
    if (kind === 'pages' && pages.has(id)) {
      const page = pages.get(id);
      if (part === 'markdown') {
        if (method === 'PATCH') page.markdown = `${page.markdown.trimEnd()}\n\n${render(body.insert_content.content)}`;
        return { object: 'page_markdown', id, markdown: page.markdown, truncated: false, unknown_block_ids: [] };
      }
      if (method === 'PATCH') {
        if ('in_trash' in body) page.in_trash = body.in_trash;
        for (const [name, value] of Object.entries(body.properties ?? {})) Object.assign(page.properties[name], value);
      }
      return view(page);
    }
    if (parents[id]) return { id, parent: parents[id] };
    return null;
  }

  const server = createServer(async (request, response) => {
    let text = '';
    for await (const chunk of request) text += chunk;
    const body = text ? JSON.parse(text) : undefined;
    calls.push({ method: request.method, path: request.url, body });
    const send = (status, value) => response.writeHead(status, { 'Content-Type': 'application/json' }).end(JSON.stringify(value));
    if (crash?.(request, body)) return request.socket.destroy();
    // A careless service repeats the request, token included, in its answer.
    const echo = `${request.headers.authorization} ${text.slice(0, 40)}`;
    if (refuse || request.headers.authorization !== `Bearer ${token}`) return send(401, { code: 'unauthorized', message: `API token is invalid: ${echo}` });
    const result = answer(request.method, request.url, body);
    if (lose?.(request, body)) return request.socket.destroy();
    return result ? send(200, result) : send(404, { code: 'object_not_found', message: `Could not find it: ${echo}` });
  });
  await new Promise((done) => { server.listen(0, '127.0.0.1', done); });
  return {
    calls, pages, add, base: `http://127.0.0.1:${server.address().port}`,
    writes: () => calls.filter(({ method, path }) => method !== 'GET' && !/\/(query|search)$/.test(path)),
    close: () => new Promise((done) => { server.closeAllConnections(); server.close(done); }),
  };
}
