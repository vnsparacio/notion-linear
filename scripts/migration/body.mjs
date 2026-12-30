// Compares a body as the migration wrote it with the body Notion returned.
// The rules are in docs/migration-plan.md, "Comparing a body": a content
// difference stops the run, a formatting difference is only listed.
//
// Both texts go through one parser, which knows Markdown and the tags Notion
// answers with. It gives a stream of tokens: every character that is not a
// space, and code, link targets, images and section borders as wholes. Block
// types, bold and spacing are attributes of the tokens. If the streams agree,
// the content does, and a differing attribute is a formatting difference.

const PUNCTUATION = /[!-/:-@[-`{-~]/;
const FENCE = /^(\s*)(`{3,}|~{3,})\s*([^`]*)$/;
const ITEM = /^(\s*)([-*+]|\d{1,9}[.)])(?:\s+(.*)|)$/;
const SEPARATOR = /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/;
const QUOTE = /^\s{0,3}(?:>\s?)+/;
const DIVIDER = /^\s{0,3}([-*_])(\s*\1){2,}\s*$/;
const CONTAINER = /^\s*<(\/?)(toggle|quote|callout|li|ul|ol|p|h[1-6]|todo|columns|column|tabs|tab|synced-block)\b([^>]*?)(\/?)>\s*(.*)$/;
const TAG = /^<(\/?)(b|i|s|u|strong|em|del|span|br|code|mention|a|p|empty-block)\b([^>]*?)(\/?)>/;
const ENTITIES = { lt: '<', gt: '>', amp: '&', quot: '"', '#39': "'", nbsp: '\u00a0' };
const LANGUAGES = {
  '': 'javascript', js: 'javascript', sh: 'bash', shell: 'bash', zsh: 'bash', ts: 'typescript', py: 'python',
  rb: 'ruby', yml: 'yaml', md: 'markdown', text: 'plain text', plaintext: 'plain text', txt: 'plain text',
};
const EXACT_LINE = /^(Linear labels|Linear project|Duplicate of|Related): /;

const attribute = (text, name) => text.match(new RegExp(`\\b${name}="([^"]*)"`))?.[1];
const language = (name) => {
  const key = name.trim().toLowerCase();
  return LANGUAGES[key] ?? key;
};

// --- inline text -------------------------------------------------------

const isSpace = (char) => char === undefined || /\s/.test(char);
const isMark = (char) => char !== undefined && /[\p{P}\p{S}]/u.test(char);

// Where the `](target)` of a link ends, or null. `open` is the index of `[`.
function readLink(text, open) {
  let depth = 0;
  let at = open;
  for (; at < text.length; at++) {
    if (text[at] === '\\') at++;
    else if (text[at] === '`') {
      const run = text.slice(at).match(/^`+/)[0];
      const end = closingTicks(text, at + run.length, run.length);
      at = end < 0 ? at + run.length - 1 : end + run.length - 1;
    } else if (text[at] === '[') depth++;
    else if (text[at] === ']' && --depth === 0) break;
  }
  if (depth !== 0 || text[at + 1] !== '(') return null;
  const target = text.slice(at + 2).match(/^\s*(?:<([^<>\n]*)>|((?:\\.|[^\s()\\]|\((?:\\.|[^\s()\\])*\))*))(?:\s+(?:"[^"]*"|'[^']*'))?\s*\)/);
  if (!target) return null;
  return {
    label: text.slice(open + 1, at),
    target: (target[1] ?? target[2]).replace(/\\([!-/:-@[-`{-~])/g, '$1').replaceAll('&amp;', '&'),
    end: at + 2 + target[0].length,
  };
}

function closingTicks(text, from, length) {
  for (const run of text.slice(from).matchAll(/`+/g)) {
    if (run[0].length === length) return from + run.index;
  }
  return -1;
}

// Splits inline text into pieces: characters, code, images, link targets and
// the marks around them. Emphasis is settled afterwards, as CommonMark does.
function scan(text) {
  const out = [];
  let at = 0;
  const literal = (value) => out.push({ t: 'char', v: value });
  while (at < text.length) {
    const char = text[at];
    const rest = text.slice(at);
    if (char === '\\') {
      const next = text[at + 1];
      if (next === '\n') literal('\n');
      else if (next !== undefined && PUNCTUATION.test(next)) literal(next);
      else {
        literal('\\');
        at += 1;
        continue;
      }
      at += 2;
    } else if (char === '`') {
      const run = rest.match(/^`+/)[0];
      const end = closingTicks(text, at + run.length, run.length);
      if (end < 0) {
        for (const tick of run) literal(tick);
        at += run.length;
        continue;
      }
      let value = text.slice(at + run.length, end).replaceAll('\n', ' ');
      if (/^ .* $/.test(value) && value.trim()) value = value.slice(1, -1);
      out.push({ t: 'code', v: value });
      at = end + run.length;
    } else if (char === '!' && text[at + 1] === '[' && readLink(text, at + 1)) {
      const { label, target, end } = readLink(text, at + 1);
      out.push(...scan(label), { t: 'image', v: target });
      at = end;
    } else if (char === '[' && readLink(text, at)) {
      const { label, target, end } = readLink(text, at);
      out.push({ t: 'open', v: 'link' }, ...scan(label), { t: 'link', v: target });
      at = end;
    } else if (char === '<' && /^<https?:\/\/[^\s<>]+>/.test(rest)) {
      const [whole] = rest.match(/^<[^>]+>/);
      for (const c of whole.slice(1, -1)) literal(c);
      at += whole.length;
    } else if (char === '<' && TAG.test(rest)) {
      const [whole, closing, name, attributes, empty] = rest.match(TAG);
      at += whole.length;
      if (name === 'br') literal('\n');
      else if (name === 'code' && !closing) {
        const end = text.indexOf('</code>', at);
        out.push({ t: 'code', v: text.slice(at, end < 0 ? text.length : end) });
        at = end < 0 ? text.length : end + 7;
      } else if (name === 'mention' && !closing) {
        const end = empty ? at : text.indexOf('</mention>', at);
        const stop = end < 0 ? text.length : end;
        for (const c of text.slice(at, stop)) literal(c);
        out.push({ t: 'link', v: attribute(attributes, 'url') ?? '' });
        at = empty || end < 0 ? stop : stop + '</mention>'.length;
      } else if (!empty && name !== 'p') {
        const kind = { strong: 'b', em: 'i', del: 's' }[name] ?? name;
        out.push({ t: closing ? 'end' : 'begin', v: kind });
      }
    } else if (char === '&' && /^&(lt|gt|amp|quot|#39|nbsp);/.test(rest)) {
      const [whole, name] = rest.match(/^&([^;]+);/);
      literal(ENTITIES[name]);
      at += whole.length;
    } else if (char === '*' || char === '_' || (char === '~' && rest.startsWith('~~'))) {
      const run = rest.match(/^(\*+|_+|~+)/)[0];
      const before = text[at - 1];
      const after = text[at + run.length];
      const left = !isSpace(after) && (!isMark(after) || isSpace(before) || isMark(before));
      const right = !isSpace(before) && (!isMark(before) || isSpace(after) || isMark(after));
      const word = char === '_';
      out.push({
        t: 'run', v: char, n: run.length, size: run.length,
        opens: left && (!word || !right || isMark(before)),
        closes: right && (!word || !left || isMark(after)),
      });
      at += run.length;
    } else {
      const [point] = rest;
      literal(point);
      at += point.length;
    }
  }
  return out;
}

// Pairs the emphasis runs. What is left of a run is literal text.
function pair(pieces) {
  const inserts = new Map();
  const put = (piece, side, item) => {
    if (!inserts.has(piece)) inserts.set(piece, { before: [], after: [] });
    inserts.get(piece)[side].push(item);
  };
  const open = [];
  for (const piece of pieces) {
    if (piece.t !== 'run') continue;
    while (piece.closes && piece.n > 0) {
      let index = open.length - 1;
      const blocked = (o) => o.v !== piece.v
        || (piece.v === '~' ? o.n < 2 || piece.n < 2 : (o.closes || piece.opens) && (o.size + piece.size) % 3 === 0 && (o.size % 3 || piece.size % 3));
      while (index >= 0 && blocked(open[index])) index--;
      if (index < 0) break;
      const from = open[index];
      const width = from.n >= 2 && piece.n >= 2 ? 2 : 1;
      const kind = piece.v === '~' ? 's' : width === 2 ? 'b' : 'i';
      from.n -= width;
      piece.n -= width;
      put(from, 'after', { t: 'begin', v: kind });
      put(piece, 'before', { t: 'end', v: kind });
      open.length = from.n > 0 ? index + 1 : index;
    }
    if (piece.opens && piece.n > 0) open.push(piece);
  }
  return pieces.flatMap((piece) => {
    if (piece.t !== 'run') return [piece];
    const { before = [], after = [] } = inserts.get(piece) ?? {};
    const rest = Array.from({ length: piece.n }, () => ({ t: 'char', v: piece.v }));
    // A closer keeps its literal rest after the end mark, an opener before the start.
    return [...before, ...rest, ...after.reverse()];
  });
}

// A link that says no more than its text: a bare address, or the one Notion
// puts on a file name. Its target needs no comparison of its own.
function linkKind(label, target) {
  if (target === label) return 'self';
  if (target === `http://${label}` || target === `https://${label}`) return 'added';
  return 'link';
}

// -> [{ t: 'char'|'code'|'image'|'link'|'softlink', v, marks, gap }]
export function parseInline(text) {
  const tokens = [];
  const marks = [];
  const links = [];
  let gap = '';
  const push = (t, v) => {
    tokens.push({ t, v, gap, marks: [...new Set(marks)].sort().join('') });
    gap = '';
  };
  for (const piece of pair(scan(text))) {
    if (piece.t === 'char' && /\s/.test(piece.v)) gap = piece.v === '\n' || gap === '\n' ? '\n' : ' ';
    else if (piece.t === 'begin') marks.push(piece.v);
    else if (piece.t === 'end') {
      if (marks.includes(piece.v)) marks.splice(marks.lastIndexOf(piece.v), 1);
    } else if (piece.t === 'open') links.push(tokens.length);
    else if (piece.t === 'link') {
      const label = tokens.slice(links.pop() ?? tokens.length).map((token) => token.v).join('');
      const kind = linkKind(label, piece.v);
      const held = gap;
      gap = '';
      if (kind === 'link') push('link', piece.v);
      else if (kind === 'added') push('softlink', piece.v);
      gap = held;
    } else push(piece.t, piece.v);
  }
  return tokens;
}

// --- blocks ------------------------------------------------------------

const width = (indent) => indent.replaceAll('\t', '    ').length;

function splitRow(line) {
  const cells = [];
  let cell = '';
  const inner = line.trim().replace(/^\|/, '');
  for (let at = 0; at < inner.length; at++) {
    if (inner[at] === '\\' && inner[at + 1] === '|') {
      cell += '\\|';
      at++;
    } else if (inner[at] === '|') {
      cells.push(cell);
      cell = '';
    } else cell += inner[at];
  }
  if (cell.trim()) cells.push(cell);
  // Inside code a border is escaped too, but the backslash is not part of it.
  return cells.map((text) => text.trim().replace(/(`+)(.+?)\1|<code>.*?<\/code>/g, (code) => code.replaceAll('\\|', '|')));
}

// -> [{ type, level, line, text | code | rows, number, language, checked, title }]
export function parseBlocks(source) {
  const lines = source.replace(/\r\n?/g, '\n').split('\n');
  const blocks = [];
  const containers = [];
  let lists = [];
  let paragraph = null;
  let quoted = false;
  const push = (block) => {
    // The two ways to write a quote count as the same nesting.
    const outer = containers.map((c) => c.name).filter((name) => name !== 'quote');
    blocks.push({ level: outer.length + lists.length, in: [...outer, ...(inQuote() ? ['quote'] : [])].join('>'), ...block });
    return blocks.at(-1);
  };
  const inQuote = () => quoted || containers.some((c) => c.name === 'quote');
  const unquote = (text) => (quoted ? text.replace(QUOTE, '') : text);
  const close = () => { paragraph = null; };
  // Notion indents nested blocks by 2 or 3 spaces, whatever the marker.
  const leaveLists = (indent) => {
    while (lists.length && indent < lists.at(-1).indent + 2) lists.pop();
  };

  for (let at = 0; at < lines.length; at++) {
    let line = lines[at];
    const number = at + 1;
    // A quote is read line by line. Its marker is formatting.
    if (QUOTE.test(line)) {
      if (!quoted) {
        close();
        lists = [];
      }
      quoted = true;
      line = unquote(line);
    } else if (quoted) {
      quoted = false;
      close();
      lists = [];
    }
    const type = inQuote() ? 'quote' : 'paragraph';

    if (!line.trim()) {
      close();
      continue;
    }
    const indent = width(line.match(/^\s*/)[0]);

    const fence = line.match(FENCE);
    if (fence && !(fence[2][0] === '`' && fence[3].includes('`'))) {
      close();
      leaveLists(indent);
      const code = [];
      const end = new RegExp(`^\\s*${fence[2][0]}{${fence[2].length},}\\s*$`);
      for (at++; at < lines.length && !end.test(unquote(lines[at])); at++) {
        let inner = unquote(lines[at]);
        for (let cut = 0; cut < fence[1].length && /^[ \t]/.test(inner); cut++) inner = inner.slice(1);
        code.push(inner);
      }
      push({ type: 'code', line: number, code: code.join('\n'), language: language(fence[3]), closed: at < lines.length });
      continue;
    }

    const container = line.match(CONTAINER);
    if (container) {
      close();
      const [, closing, name, attributes, empty, rest] = container;
      if (closing) {
        lists = [];
        const index = containers.findLastIndex((c) => c.name === name);
        if (index >= 0) {
          const [gone] = containers.splice(index);
          lists = gone.lists;
          if (name === 'toggle') push({ type: 'end', line: number, title: gone.title });
        }
        continue;
      }
      if (empty) continue;
      leaveLists(indent);
      const inline = rest.match(new RegExp(`^(.*)</${name}>\\s*$`));
      if (name === 'toggle') {
        // The title is everything up to the first blank line.
        const title = rest && !inline ? [rest] : inline ? [inline[1]] : [];
        if (!inline) {
          while (at + 1 < lines.length && lines[at + 1].trim() && !/^\s*<\/toggle>/.test(lines[at + 1])) title.push(lines[++at]);
        }
        const text = title.join('\n').trim();
        push({ type: 'section', line: number, title: text, heading: attribute(attributes, 'heading') });
        if (inline) push({ type: 'end', line: number, title: text });
        else {
          containers.push({ name, title: text, lists });
          lists = [];
        }
        continue;
      }
      const block = { type: '', line: number };
      block.type = { li: 'bullet', p: type, todo: 'todo' }[name] ?? (/^h\d$/.test(name) ? `heading ${name[1]}` : name);
      if (name === 'todo') block.checked = attribute(attributes, 'checked') === 'true';
      if (inline) {
        push({ ...block, text: inline[1] });
        continue;
      }
      if (!['ul', 'ol', 'columns', 'tabs', 'column'].includes(name)) paragraph = push({ ...block, text: rest });
      containers.push({ name, lists });
      lists = [];
      continue;
    }

    if (/^\s*<table[\s>]/.test(line)) {
      close();
      let html = line;
      while (!/<\/table>/.test(html) && at + 1 < lines.length) html += `\n${lines[++at]}`;
      const rows = [...html.matchAll(/<tr\b[^>]*>([\s\S]*?)(?=<tr\b|<\/table>)/g)]
        .map(([, row]) => [...row.matchAll(/<t[hd]\b[^>]*>([\s\S]*?)<\/t[hd]>/g)].map(([, cell]) => cell.trim()));
      push({ type: 'table', line: number, rows, align: '' });
      continue;
    }
    const rule = unquote(lines[at + 1] ?? '');
    if (line.includes('|') && rule.includes('|') && SEPARATOR.test(rule)) {
      close();
      const rows = [splitRow(line)];
      const align = splitRow(rule)
        .map((cell) => (cell.startsWith(':') ? 'l' : '') + (cell.endsWith(':') ? 'r' : '')).join(',');
      for (at += 2; at < lines.length; at++) {
        const row = unquote(lines[at]);
        if (!row.includes('|')) break;
        rows.push(splitRow(row));
      }
      at--;
      push({ type: 'table', line: number, rows, align });
      continue;
    }

    if (DIVIDER.test(line)) {
      close();
      lists = [];
      push({ type: 'divider', line: number });
      continue;
    }

    const heading = line.match(/^\s{0,3}(#{1,6})\s+(.*?)(?:\s+#+)?\s*$/);
    if (heading) {
      close();
      lists = [];
      push({ type: `heading ${heading[1].length}`, line: number, text: heading[2] });
      continue;
    }

    const item = line.match(ITEM);
    if (item && !(paragraph && /^\d/.test(item[2]) && !/^1[.)]$/.test(item[2]) && !lists.length)) {
      close();
      // Whatever starts left of an item's text is not inside that item.
      let same = null;
      while (lists.length && indent < lists.at(-1).indent + 2) same = lists.pop();
      if (same && Math.abs(same.indent - indent) > 1) same = null;
      const ordered = /^\d/.test(item[2]);
      const ordinal = ordered ? (same?.ordered ? same.ordinal + 1 : Number.parseInt(item[2], 10)) : null;
      const todo = item[3]?.match(/^\[([ xX])\](?:\s+(.*)|)$/);
      const block = {
        type: todo ? 'todo' : ordered ? 'number' : 'bullet', line: number,
        text: (todo ? todo[2] : item[3]) ?? '', number: ordinal, sign: item[2],
      };
      if (todo) block.checked = todo[1] !== ' ';
      paragraph = push(block);
      lists.push({ indent, ordered, ordinal });
      continue;
    }

    if (paragraph) {
      paragraph.text += `\n${line.trimStart()}`;
      continue;
    }
    leaveLists(indent);
    paragraph = push({ type, line: number, text: line.trim() });
  }
  while (containers.length) {
    const gone = containers.pop();
    if (gone.name === 'toggle') push({ type: 'open', line: lines.length, title: gone.title });
  }
  return blocks;
}

// --- one stream of tokens ----------------------------------------------

function tokensOf(blocks) {
  const out = [];
  for (const block of blocks) {
    const from = out.length;
    // A mark is what the block would leave behind if it became plain text.
    const mark = (v) => out.push({ t: 'mark', v });
    const inline = (text) => {
      const tokens = parseInline(text);
      if (tokens.length) tokens[0].gap = '';
      out.push(...tokens);
    };
    if (block.type === 'section' || block.type === 'end' || block.type === 'open') {
      out.push({ t: block.type, v: block.title });
    } else if (block.type === 'code') {
      mark('`'.repeat(3));
      out.push({ t: 'block', v: block.code });
      mark('`'.repeat(3));
    } else if (block.type === 'divider') out.push({ t: 'divider', v: '---' });
    else if (block.type === 'table') {
      block.rows.forEach((row, index) => {
        mark('|');
        for (const cell of row) {
          inline(cell);
          mark('|');
        }
        if (index === 0) mark('rule');
      });
    } else {
      if (block.type.startsWith('heading')) mark('#'.repeat(Number(block.type.at(-1))));
      if (block.type === 'quote') mark('>');
      if (block.type === 'bullet' || block.type === 'todo') mark('-');
      if (block.type === 'number') out.push({ t: 'number', v: block.number });
      // The state of a checkbox is content. As plain text it reads the same.
      if (block.type === 'todo') for (const v of block.checked ? '[x]' : '[]') out.push({ t: 'char', v, gap: '', marks: '', box: true });
      inline(block.text);
    }
    for (let at = from; at < out.length; at++) out[at].block = block;
  }
  return out;
}

const show = (tokens, at) => {
  const text = tokens.slice(Math.max(0, at - 12), at + 12)
    .filter((token) => ['char', 'code', 'block', 'link', 'image', 'section'].includes(token.t))
    .map((token) => (token.gap || token.t !== 'char' ? ' ' : '') + String(token.v).slice(0, 60)).join('');
  return text.trim() || 'end of the text';
};

const RULE = /^\|?:?-+:?(\|:?-+:?)*\|?/;

// How many characters of `tokens` from `at` spell the mark as plain text.
function spells(tokens, at, mark, block) {
  const plain = (index) => tokens[index]?.t === 'char' && tokens[index].block.type !== block.type;
  if (mark === 'rule') {
    let end = at;
    while (plain(end) && /[|:-]/.test(tokens[end].v)) end++;
    const text = tokens.slice(at, end).map((token) => token.v).join('');
    return text.match(RULE)?.[0].length ?? 0;
  }
  const options = mark === '-' ? ['-', '*', '+'] : [mark];
  return options.find((option) => [...option].every((c, index) => plain(at + index) && tokens[at + index].v === c))?.length ?? 0;
}

function exactLines(blocks) {
  const lines = [];
  for (const block of blocks) {
    if (block.type === 'section') break;
    if (block.text === undefined) continue;
    const tokens = parseInline(block.text);
    const plain = tokens.map((token) => (token.gap ? ' ' : '') + token.v).join('').trimStart();
    if (EXACT_LINE.test(plain)) lines.push({ line: block.line, text: plain, form: JSON.stringify([block.type, tokens]) });
  }
  return lines;
}

const describe = (block) => (block.type === 'number' ? 'numbered item' : block.type === 'todo' ? 'checkbox' : block.type);

/**
 * -> { content: null | { line, reason, expected, actual },
 *      formatting: [{ line, change, near }] }
 * `line` is a line of the recorded text. The last three quote a part of the text.
 * If `hide` finds something to hide in either body, they quote nothing: a part
 * of what must be hidden would no longer be known as such.
 */
export function compareBodies(recorded, returned, { hide = String } = {}) {
  const wanted = parseBlocks(recorded);
  const found = parseBlocks(returned);
  const a = tokensOf(wanted);
  const b = tokensOf(found);
  const holds = [recorded, returned, ...[a, b].map((tokens) => tokens.map((token) => token.v).join(''))].some((text) => hide(text) !== text);
  const quote = (text) => (holds ? '(not shown: this text holds the token)' : text);
  const formatting = [];
  const seen = new Set();
  const note = (token, change, at) => {
    const key = `${token.block.line}:${change}`;
    if (seen.has(key)) return;
    seen.add(key);
    formatting.push({ line: token.block.line, change, near: quote(show(a, at)) });
  };
  const fail = (reason, i, j) => ({
    content: { line: (a[i] ?? a.at(-1))?.block.line ?? 1, reason, expected: quote(show(a, i)), actual: quote(show(b, j)) },
    formatting,
  });
  if (/<unknown\b/.test(returned) && !/<unknown\b/.test(recorded)) {
    return { content: { line: 1, reason: 'Notion left a part of the body out', expected: '', actual: '<unknown>' }, formatting };
  }

  let i = 0;
  let j = 0;
  let last = [];
  while (i < a.length || j < b.length) {
    const x = a[i];
    const y = b[j];
    if (y?.t === 'mark') {
      j++;
      continue;
    }
    if (x?.t === 'divider' || (y?.t === 'divider' && x?.t !== 'mark')) {
      if (x?.t !== 'divider') {
        if (x ?? a[i - 1]) note(x ?? a[i - 1], 'a divider was added', i);
      } else {
        if (y?.t !== 'divider') {
          note(x, 'a divider was lost', i);
          j += spells(b, j, '---', x.block);
        }
        i++;
      }
      if (y?.t === 'divider') j++;
      continue;
    }
    // Notion adds a link to a file name or a bare address.
    if (y?.t === 'softlink' && !(x?.t === 'softlink' || x?.t === 'link')) {
      if (a[i - 1]) note(a[i - 1], 'a link was added', i - 1);
      j++;
      continue;
    }
    if (x?.t === 'mark') {
      const length = spells(b, j, x.v, x.block);
      if (length) note(x, `${describe(x.block)} became plain text`, i);
      j += length;
      i++;
      continue;
    }
    if (x?.t === 'number') {
      if (y?.t === 'number') {
        if (x.v !== y.v) return fail(`the number of a list item changed from ${x.v} to ${y.v}`, i, j);
        if (x.block.level !== y.block.level) note(x, 'the nesting level changed', i);
        j++;
      } else {
        const digits = String(x.v);
        const sign = b[j + digits.length]?.v;
        if (spells(b, j, digits, x.block) && (sign === '.' || sign === ')')) j += digits.length + 1;
        note(x, 'a numbered item lost its form', i);
      }
      i++;
      continue;
    }
    if (y?.t === 'number') {
      if (x) note(x, `${describe(x.block)} became a numbered item`, i);
      j++;
      continue;
    }
    if (!x || !y) return fail(x ? 'text is missing' : 'text was added', i, j);
    const same = x.v === y.v && (x.t === y.t || (x.t === 'softlink' && y.t === 'link') || (x.t === 'link' && y.t === 'softlink'));
    if (!same) {
      const reasons = {
        code: 'code changed', block: 'a code block changed', link: 'a link target changed', softlink: 'a link target changed',
        image: 'an image changed', section: 'a collapsed section is missing, out of place or has text in its title',
        end: 'a collapsed section ends in another place', open: 'a collapsed section does not end',
      };
      const box = x.box || y.box ? 'the state of a checkbox changed' : null;
      return fail(box ?? reasons[x.t] ?? reasons[y.t] ?? 'text changed', i, j);
    }
    const [p, q] = [x.block, y.block];
    if (x.t === 'section' && p.heading !== q.heading) note(x, 'the heading of a collapsed section changed', i);
    else if (p.type !== q.type) note(x, `${describe(p)} became ${describe(q)}`, i);
    else if (p.level !== q.level || p.in !== q.in) note(x, 'the nesting level changed', i);
    if (x.t === 'block' && q.type === 'code' && p.language !== q.language) note(x, 'the language of a code block changed', i);
    if (p.type === 'table' && q.type === 'table' && p.align !== q.align) note(x, 'the alignment of a table column changed', i);
    if ((x.marks ?? '') !== (y.marks ?? '')) note(x, 'bold, italic or another text style changed', i);
    if (p.type === q.type) {
      const [begins, starts] = [p !== last[0], q !== last[1]];
      if (begins !== starts) note(x, begins ? 'a block was joined to the one before' : 'a block was split', i);
      else if (!begins && (x.gap ?? '') !== (y.gap ?? '')) {
        note(x, x.gap === '\n' || y.gap === '\n' ? 'a line break changed' : 'spacing changed', i);
      }
    }
    last = [p, q];
    i++;
    j++;
  }

  // These lines are read by people and by the run, so they must be exact.
  const [lines, others] = [exactLines(wanted), exactLines(found)];
  for (let index = 0; index < Math.max(lines.length, others.length); index++) {
    if (lines[index]?.form !== others[index]?.form) {
      return {
        content: {
          line: lines[index]?.line ?? 1, reason: 'a line about the Linear ticket is not exactly as recorded',
          expected: quote(lines[index]?.text ?? ''), actual: quote(others[index]?.text ?? ''),
        },
        formatting,
      };
    }
  }
  return { content: null, formatting };
}
