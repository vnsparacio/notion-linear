// F11 and F13 of specs/ENG-57/checks.md, on saved texts. All of it is made up.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { compareBodies } from '../migration/body.mjs';

const read = (name) => readFileSync(new URL(`./fixtures/notion-migration/${name}`, import.meta.url), 'utf8');
const RECORDED = read('recorded.md');
const RETURNED = read('returned.md');

// Replaces exactly one place, so that a test cannot pass by changing nothing.
function change(from, to, text = RETURNED) {
  assert.equal(text.split(from).length, 2, `once: ${from}`);
  return text.replace(from, () => to);
}
const changes = (recorded, returned) => compareBodies(recorded, returned).formatting.map((difference) => difference.change);

test('the forms Notion uses for the same body are equal', () => {
  assert.deepEqual(compareBodies(RECORDED, RETURNED), { content: null, formatting: [] });
  assert.deepEqual(compareBodies(RECORDED, RECORDED), { content: null, formatting: [] });
});

test('F11: a difference in formatting only is listed with its place, and is not content', () => {
  const cases = [
    ['bold lost', change('<b>check</b>', 'check'), /style/],
    ['italic lost', change('<i>sample</i>', 'sample'), /style/],
    ['heading lost', change('## Steps', 'Steps'), /heading 2 became/],
    ['another heading level', change('## Steps', '### Steps'), /heading 2 became heading 3/],
    ['quote lost', change('> The first', 'The first'), /quote became paragraph/],
    ['list flattened', change('  1. Open', '1. Open'), /nesting level/],
    ['bullet lost', change('- Prepare', 'Prepare'), /bullet became paragraph/],
    ['language of a code block', change('```javascript', '```python'), /language/],
    ['column alignment', change('| :--- | ---: | :---: |', '| --- | --- | --- |'), /alignment/],
    ['a divider lost', change('\n---\n', '\n'), /divider was lost/],
    ['a line break lost', change('.<br />A second', '. A second'), /line break/],
    ['a numbered item joined to the heading', change('Steps\n\n1. Read', 'Steps<br />1. Read'), /numbered item/],
    ['two paragraphs joined', change('here yet.', 'here yet.', change('now.\n\n- [ ] Remove', 'now.<br />\\- \\[ \\] Remove')), /checkbox became plain text/],
  ];
  for (const [name, returned, expected] of cases) {
    const result = compareBodies(RECORDED, returned);
    assert.equal(result.content, null, name);
    assert.ok(result.formatting.some((difference) => expected.test(difference.change)), `${name}: ${JSON.stringify(result.formatting)}`);
    assert.ok(result.formatting.every(({ line, near }) => line > 0 && near), name);
  }
});

test('F11: a checkbox, a paragraph and a table that became plain text in a bullet are formatting', () => {
  const recorded = '- Run ``a`b`` now\n- [ ] Ask\n\nA paragraph.\n\n| Name | Count |\n|---|---|\n| alpha | 1 |\n\nThe end.';
  const plain = '- Run ``a`b`` now<br />\\- \\[ \\] Ask<br /><br />A paragraph.<br /><br />\\| Name \\| Count \\|<br />\\|---\\|---\\|<br />\\| alpha \\| 1 \\|\n\nThe end.';
  const { content, formatting } = compareBodies(recorded, plain);
  assert.equal(content, null);
  assert.ok(formatting.some(({ change: text }) => /checkbox became/.test(text)));
  assert.ok(formatting.some(({ change: text }) => /table became/.test(text)));
  // The same words with the table's marks gone altogether.
  assert.equal(compareBodies(recorded, '- Run ``a`b`` now \\[ \\] Ask A paragraph. Name Count alpha 1\n\nThe end.').content, null);
  // The state of the checkbox is gone, or a cell is.
  assert.match(compareBodies(recorded, plain.replace('\\[ \\] ', '')).content.reason, /checkbox/);
  assert.ok(compareBodies(recorded, plain.replace('\\[ \\]', '\\[x\\]')).content);
  assert.ok(compareBodies(recorded, plain.replace('alpha', '')).content);
});

test('F11: a link that Notion added to a file name is formatting, a lost or other link is not', () => {
  assert.deepEqual(changes('Read notes.md first.', 'Read [notes.md](http://notes.md) first.'), ['a link was added']);
  assert.ok(compareBodies('Read notes.md first.', 'Read [notes.md](https://example.com/x) first.').content);
  assert.ok(compareBodies('Read [notes.md](http://notes.md).', 'Read notes.md.').content);
  assert.ok(compareBodies('See https://example.com/a now', 'See [https://example.com/a](https://example.com/b) now').content);
});

test('F13: every kind of content change fails', () => {
  const cases = {
    'a word changed': change('works now', 'works then'),
    'a word missing': change('Write the rows', 'Write rows'),
    'a word added': change('Read the file', 'Read the whole file'),
    'words out of order': change('Name | Count', 'Count | Name'),
    'a number changed': change('| 22 |', '| 23 |'),
    'a line of code changed': change('run(rows);', 'run(row);'),
    'a line break in code lost': change('[1, 2];\n\n', '[1, 2];\n'),
    'indentation in code lost': change('  if (rows)', 'if (rows)'),
    'inline code changed': change('__init__', 'init'),
    'a link target changed': change('(https://example.com/notes_v2)', '(https://example.com/notes_v3)'),
    'a link target lost': change('[the notes](https://example.com/notes_v2)', 'the notes'),
    'an image changed': change('chart.png', 'other.png'),
    'a checkbox ticked': change('- [ ] Ask', '- [x] Ask'),
    'a checkbox unticked': change('- [x] Add', '- [ ] Add'),
    'a checkbox state lost': change('- [ ] Ask', '- Ask'),
    'a list number changed': change('1. Read the file\n2. Write', '4. Read the file\n5. Write'),
    'the Related line changed': change('ABC-9, ABC-12', 'ABC-9, ABC-13'),
    'the Related line in bold': change('Related: ABC-9', 'Related: <b>ABC-9</b>'),
    'spacing in the project line': change('importer; milestone', 'importer;milestone'),
    'the label line joined to another': change('research\n\nLinear project', 'research<br />Linear project'),
    'the Workpad gone': RETURNED.slice(0, RETURNED.lastIndexOf('<toggle')),
    'the Workpad text in its title': change('Workpad\n\nNothing', 'Workpad\nNothing'),
    'the history text in its title': change('Linear history\n\nCopied', 'Linear history<br />Copied'),
    'a section turned into a heading': change('<toggle heading="h2">\nWorkpad\n\nNothing here yet.\n</toggle>', '## Workpad\n\nNothing here yet.'),
    'a part left out': change('The import works now.', '<unknown url="https://example.com/x" alt="embed" />'),
  };
  for (const [name, returned] of Object.entries(cases)) {
    const { content } = compareBodies(RECORDED, returned);
    assert.ok(content, name);
    assert.ok(content.reason && content.line > 0, name);
  }
});

test('F13: sections in the wrong order fail', () => {
  const [head, history, workpad] = RETURNED.split(/(?=<toggle)/);
  assert.equal(compareBodies(RECORDED, `${head}${history}${workpad}`).content, null);
  assert.ok(compareBodies(RECORDED, `${head}${workpad}\n${history}`).content);
});

test('F13: a body cut off anywhere fails', () => {
  // Up to the last character that is not a space.
  const end = RETURNED.trimEnd().length;
  for (let length = 0; length < end; length++) {
    assert.ok(compareBodies(RECORDED, RETURNED.slice(0, length)).content, `cut at ${length}: ${RETURNED.slice(length - 20, length)}`);
  }
});

test('F13: each line of text taken out in turn fails', () => {
  const lines = RETURNED.split('\n');
  lines.forEach((line, index) => {
    // A divider and the row under a table's head are formatting; the rest is not.
    if (!line.trim() || /^(---|\| :---.*)$/.test(line)) return;
    assert.ok(compareBodies(RECORDED, lines.toSpliced(index, 1).join('\n')).content, `line ${index + 1}: ${line}`);
  });
});
