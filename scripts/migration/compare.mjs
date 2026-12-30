// The comparison every caller uses: compareBodies, and what it cannot see.
//
// Notion cuts a link at every change of style in its text, so `[a `b`](x)` comes
// back as `[a ](x)[<code>b</code>](x)`. Neighboring links with one address are
// therefore read as one link, on both sides. The rule is in
// docs/migration-plan.md, "Comparing a body".
//
// It is not in body.mjs because the owner's approval of a record covers the text
// of that file (codeSum in record.mjs).
import { compareBodies, parseBlocks, parseInline } from './body.mjs';

// The same form of a target as in body.mjs.
const TARGET = /^\]\(\s*(?:<([^<>\n]*)>|((?:\\.|[^\s()\\]|\((?:\\.|[^\s()\\])*\))*))(?:\s+(?:"[^"]*"|'[^']*'))?\s*\)/;

// Where the code that starts at `at` ends, or null.
function codeEnd(line, at) {
  if (line.startsWith('<code>', at)) {
    const end = line.indexOf('</code>', at);
    return end < 0 ? null : end + '</code>'.length;
  }
  const [run] = line.slice(at).match(/^`*/);
  if (!run) return null;
  for (const other of line.slice(at + run.length).matchAll(/`+/g)) {
    if (other[0].length === run.length) return at + run.length + other.index + run.length;
  }
  return at + run.length;
}

// The link whose `[` is at `start`, or null.
function linkAt(line, start) {
  let depth = 0;
  for (let at = start; at < line.length;) {
    const code = codeEnd(line, at);
    if (code) {
      at = code;
      continue;
    }
    if (line[at] === '\\') at++;
    else if (line[at] === '[') depth++;
    else if (line[at] === ']' && --depth === 0) {
      const target = line.slice(at).match(TARGET);
      return target && {
        start, end: at + target[0].length, label: line.slice(start + 1, at), written: target[0],
        target: (target[1] ?? target[2]).replace(/\\([!-/:-@[-`{-~])/g, '$1').replaceAll('&amp;', '&'),
      };
    }
    at++;
  }
  return null;
}

function linksOf(line) {
  const links = [];
  for (let at = 0; at < line.length;) {
    const image = line[at] === '!' && line[at + 1] === '[';
    const link = image || line[at] === '[' ? linkAt(line, at + image) : null;
    if (link && !image) links.push(link);
    at = link?.end ?? codeEnd(line, at) ?? at + (line[at] === '\\' ? 2 : 1);
  }
  return links;
}

function joinLine(line) {
  let out = '';
  let from = 0;
  let last = null;
  for (const link of linksOf(line)) {
    // An empty tag keeps the two texts apart: two codes side by side stay two.
    const joins = last?.end === link.start && last.target === link.target && last.label && link.label;
    out = joins ? `${out.slice(0, -last.written.length)}<span/>${link.label}${link.written}` : out + line.slice(from, link.end);
    from = link.end;
    last = link;
  }
  return out + line.slice(from);
}

// -> { text, links: [{ line, covers }] }, the links whose address says more than their text
function join(source) {
  const lines = source.replace(/\r\n?/g, '\n').split('\n');
  const code = new Set();
  for (const block of parseBlocks(source)) {
    if (block.type === 'code') block.code.split('\n').forEach((_, index) => code.add(block.line + index));
  }
  const links = [];
  const text = lines.map((line, index) => {
    if (code.has(index)) return line;
    const joined = joinLine(line);
    for (const { start, end } of linksOf(joined)) {
      const tokens = parseInline(joined.slice(start, end));
      if (tokens.at(-1)?.t === 'link') links.push({ line: index + 1, covers: JSON.stringify(tokens.map(({ t, v }) => [t, v])) });
    }
    return joined;
  }).join('\n');
  return { text, links };
}

/** Takes and gives the same as compareBodies. */
export function compareTexts(recorded, returned, options) {
  const asWritten = compareBodies(recorded, returned, options);
  if (!asWritten.content) return asWritten;
  const [want, have] = [join(recorded), join(returned)];
  const result = compareBodies(want.text, have.text, options);
  if (result.content) return result;
  // compareBodies sees where a link ends, not where it starts. Joined, a part
  // that is no longer linked would not show.
  const at = want.links.findIndex(({ covers }, index) => covers !== have.links[index]?.covers);
  if (at < 0 && want.links.length === have.links.length) return result;
  return { ...result, content: { line: want.links[at]?.line ?? 1, reason: 'a link covers other text than recorded', expected: '', actual: '' } };
}
