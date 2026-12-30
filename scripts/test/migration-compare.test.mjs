// Notion cuts a link at every change of style in its text: what was one link
// comes back as several, side by side, with one address. Seen in the run, and
// tried with the forms below. All of it is made up.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { compareTexts } from '../migration/compare.mjs';

const EQUAL = { content: null, formatting: [] };
const U = 'https://example.com/pull/7';
const equal = (recorded, returned, name = recorded) => {
  assert.deepEqual(compareTexts(recorded, returned), EQUAL, name);
  // What Notion returned is equal to itself, too.
  assert.deepEqual(compareTexts(returned, returned), EQUAL, name);
};
const onlyStyle = (recorded, returned) => {
  const { content, formatting } = compareTexts(recorded, returned);
  assert.equal(content, null, recorded);
  assert.deepEqual(formatting.map(({ change }) => change), ['bold, italic or another text style changed'], recorded);
};
const stops = (recorded, returned, reason, name = returned) => {
  const { content } = compareTexts(recorded, returned);
  assert.ok(content, name);
  assert.match(content.reason, reason, name);
};

test('a link with code at the end of its text, cut in two by Notion, is equal', () => {
  equal(
    `### Pull requests and links\n\n- [ABC-7: Tests: share the helpers (open, pick) in \`lib/tools.ts\`](${U})\n\n### Comments`,
    `### Pull requests and links\n\n- [ABC-7: Tests: share the helpers (open, pick) in ](${U})[<code>lib/tools.ts</code>](${U})\n\n### Comments`,
  );
});

test('code at the start, in the middle, in several places and alone in the text of a link', () => {
  equal(`[\`lib/tools.ts\`: one line](${U})`, `[<code>lib/tools.ts</code>](${U})[: one line](${U})`);
  equal(`[Match \`a.md\` to it](${U}).`, `[Match ](${U})[<code>a.md</code>](${U})[ to it](${U}).`);
  equal(`[\`a\` \`b\` and \`c\`](${U})`, `[<code>a</code>](${U})[ ](${U})[<code>b</code>](${U})[ and ](${U})[<code>c</code>](${U})`);
  equal(`[\`a.md\`](${U})`, `[<code>a.md</code>](${U})`);
  equal(`[\`\`x\`y\`\` z](${U})`, `[<code>x\`y</code>](${U})[ z](${U})`);
  equal(`[a \`list[0]\` b](${U})`, `[a ](${U})[<code>list[0]</code>](${U})[ b](${U})`);
});

test('escaped characters, and other styles in the text of a link', () => {
  equal(`[The rate in \`r.ts\` (\\$1 or \\$2) \\[draft\\]](${U})`, `[The rate in ](${U})[<code>r.ts</code>](${U})[ (\\$1 or \\$2) \\[draft\\]](${U})`);
  equal(`[Read the **long** guide](${U})`, `[Read the ](${U})[<b>long</b>](${U})[ guide](${U})`);
  equal(`[*This* and ~~that~~](${U})`, `[<i>This</i>](${U})[ and ](${U})[<s>that</s>](${U})`);
  equal(`[**The \`a.ts\` file** now](${U})`, `[<b>The </b>](${U})[<b><code>a.ts</code></b>](${U})[<b> file</b>](${U})[ now](${U})`);
  // Bold around a link comes back inside it. That was a formatting difference before, and is one still.
  onlyStyle(`**See [the \`x\` rule](${U}) here**`, `<b>See </b>[<b>the </b>](${U})[<b><code>x</code></b>](${U})[<b> rule</b>](${U})<b> here</b>`);
  equal('[a `b`](<https://example.com/a_(b)>)', '[a ](https://example.com/a_\\(b\\))[<code>b</code>](https://example.com/a_\\(b\\))');
});

test('a link in a list, a quote, a table and a collapsed section', () => {
  equal(`- [ ] [a \`b\`](${U})`, `- [ ] [a ](${U})[<code>b</code>](${U})`);
  equal(`> [a \`b\`](${U})`, `> [a ](${U})[<code>b</code>](${U})`);
  equal(`| Name | Where |\n|---|---|\n| [a \`b\` c](${U}) | x |`, `| Name | Where |\n| --- | --- |\n| [a ](${U})[<code>b</code>](${U})[ c](${U}) | x |`);
  equal(`<toggle heading="h2">\nHistory\n\n[a \`b\`](${U})\n</toggle>`, `<toggle heading="h2">\nHistory\n\n[a ](${U})[<code>b</code>](${U})\n</toggle>`);
});

test('neighboring links that were recorded as such are read in the same way', () => {
  equal(`[one](${U})[two](${U})`, `[onetwo](${U})`);
  equal(`[one](${U})[two](${U})`, `[one](${U})[two](${U})`);
  equal(`[\`one\`](${U})[\`two\`](${U})`, `[<code>one</code>](${U})[<code>two</code>](${U})`);
  onlyStyle(`[one](${U})**[two](${U})**`, `[one](${U})[<b>two</b>](${U})`);
});

test('a changed, lost or added word, address or code mark still stops', () => {
  const recorded = `See [move it to \`lib/tools.ts\` now](${U}) here.`;
  const good = `See [move it to ](${U})[<code>lib/tools.ts</code>](${U})[ now](${U}) here.`;
  equal(recorded, good);
  const change = (from, to) => {
    assert.ok(good.includes(from), from);
    return good.replace(from, () => to);
  };
  stops(recorded, change('move it', 'move them'), /text/);
  stops(recorded, change('move it to', 'move to'), /text/);
  stops(recorded, change(' now]', ' right now]'), /text/);
  stops(recorded, change('lib/tools.ts', 'lib/tool.ts'), /code/);
  stops(recorded, change('<code>lib/tools.ts</code>', 'lib/tools.ts'), /code/);
  stops(recorded, change(' now]', ' <code>now</code>]'), /text|code/);
  stops(recorded, change(`[<code>lib/tools.ts</code>](${U})`, ''), /code/);
  stops(recorded, change(`[ now](${U})`, ''), /link|text/);
  stops(recorded, good.replaceAll('pull/7', 'pull/8'), /link/);
  for (const part of ['move it to ', '<code>lib/tools.ts</code>', ' now']) {
    // One part of the link has another address, or none.
    stops(recorded, change(`[${part}](${U})`, `[${part}](https://example.com/pull/8)`), /./);
    stops(recorded, change(`[${part}](${U})`, part), /./);
  }
  // A code mark between two codes.
  stops(`[\`ab\`](${U})`, `[<code>a</code>](${U})[<code>b</code>](${U})`, /code/);
  stops(`[\`a\`](${U})[\`b\`](${U})`, `[<code>ab</code>](${U})`, /code/);
});

test('links with different addresses, or with anything between them, are not one link', () => {
  const V = 'https://example.com/other';
  stops(`[one two](${U})`, `[one ](${U})[two](${V})`, /./);
  stops(`[one ](${U})[two](${V})`, `[one two](${U})`, /./);
  stops(`[one ](${U})[two](${V})`, `[one two](${V})`, /./);
  stops(`[one and two](${U})`, `[one](${U}) and [two](${U})`, /./);
  stops(`[one](${U}) and [two](${U})`, `[one and two](${U})`, /./);
  stops(`[one two](${U})`, `[one](${U}) [two](${U})`, /./);
  stops(`![one](${U})[two](${U})`, `![onetwo](${U})`, /./);
  stops(`[one](${U})`, `[one](${U})[](${U})`, /added/);
});

test('a link that lost a part of its text to the text beside it still stops', () => {
  // The words and the address are all there, but "one " is no longer linked.
  stops(`[one ](${U})[two](${U})`, `one [two](${U})`, /link/);
  stops(`one [two](${U})`, `[one ](${U})[two](${U})`, /./);
});

test('text in a code block, or in code, is left as it is', () => {
  const block = (text) => `\`\`\`\n${text}\n\`\`\``;
  equal(block(`[a](${U})[b](${U})`), block(`[a](${U})[b](${U})`));
  stops(block(`[a](${U})[b](${U})`), block(`[ab](${U})`), /code block/);
  stops(block(`[ab](${U})`), block(`[a](${U})[b](${U})`), /code block/);
  stops(`\`[a](${U})[b](${U})\``, `<code>[ab](${U})</code>`, /code/);
  stops(`[x \`y\`](${U})\n\n${block(`[a](${U})[b](${U})`)}`, `[x ](${U})[<code>y</code>](${U})\n\n${block(`[ab](${U})`)}`, /code block/);
});

test('a real difference is reported at its own place, not at a link that Notion cut', () => {
  const { content } = compareTexts(`[a \`b\`](${U})\n\nThe end.`, `[a ](${U})[<code>b</code>](${U})\n\nThe edge.`);
  assert.equal(content.line, 3);
  assert.equal(content.reason, 'text changed');
});

test('nothing is quoted from a text that holds what must be hidden, though a cut goes through it', () => {
  const hide = (text) => String(text).replaceAll('made-up-secret', '[token]');
  const { content } = compareTexts(`[made-up-\`secret\`](${U}) end`, `[made-up-](${U})[<code>secret</code>](${U}) and`, { hide });
  assert.ok(content);
  assert.doesNotMatch(JSON.stringify(content), /made-up|secret/);
});

test('the saved bodies compare as before', () => {
  const read = (name) => readFileSync(new URL(`./fixtures/notion-migration/${name}`, import.meta.url), 'utf8');
  assert.deepEqual(compareTexts(read('recorded.md'), read('returned.md')), EQUAL);
  assert.ok(compareTexts(read('recorded.md'), read('returned.md').replace('works now', 'works then')).content);
});
