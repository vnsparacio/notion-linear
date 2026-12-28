import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { extractLinks, findBrokenLinks } from '../check-links.mjs';

const repo = fileURLToPath(new URL('../..', import.meta.url));
const script = join(repo, 'scripts/check-links.mjs');
mkdirSync(join(repo, '.scratch'), { recursive: true });
const root = mkdtempSync(join(repo, '.scratch/check-links-'));
after(() => rmSync(root, { recursive: true, force: true }));

function write(path, text) {
  mkdirSync(dirname(join(root, path)), { recursive: true });
  writeFileSync(join(root, path), text);
}

test('extracts inline, image and reference links with their line numbers', () => {
  const text = [
    '[a](one.md) ![b](img.png "title")',
    '[c](<two words.md>) [d](paren(1).md)',
    '[ref]: three.md',
    '[![badge](badge.svg)](four.md)',
  ].join('\n');
  assert.deepEqual(extractLinks(text), [
    { line: 1, target: 'one.md' },
    { line: 1, target: 'img.png' },
    { line: 2, target: 'two words.md' },
    { line: 2, target: 'paren(1).md' },
    { line: 3, target: 'three.md' },
    { line: 4, target: 'badge.svg' },
    { line: 4, target: 'four.md' },
  ]);
});

test('ignores links in code and comments', () => {
  const text = [
    '`[a](no.md)` and ``[b](no.md) ` tick``',
    '```md',
    '[c](no.md)',
    '```',
    '  ~~~~',
    '~~~',
    '[d](no.md)',
    '  ~~~~',
    '<!-- [e](no.md)',
    '[f](no.md) -->',
    '[g](yes.md)',
  ].join('\n');
  assert.deepEqual(extractLinks(text), [{ line: 11, target: 'yes.md' }]);
});

test('reports only relative links whose file is missing', () => {
  write('docs/there.md', '# there\n');
  write('two words.md', '');
  write(
    'docs/index.md',
    [
      '[ok](there.md#section) [ok](../docs/there.md?x=1) [dir](../docs/)',
      '[root](/docs/there.md) [encoded](../two%20words.md)',
      '[web](https://example.com/x.md) [mail](mailto:someone) [anchor](#here)',
      '[broken](missing.md)',
      '[outside](../../x.md)',
    ].join('\n'),
  );
  assert.deepEqual(findBrokenLinks(root, ['docs/index.md']), [
    { file: 'docs/index.md', line: 4, target: 'missing.md' },
    { file: 'docs/index.md', line: 5, target: '../../x.md' },
  ]);
});

test('command exits 1 on a broken link in a tracked file and 0 once fixed', () => {
  const dir = mkdtempSync(join(root, 'repo-'));
  const git = (...args) => execFileSync('git', args, { cwd: dir });
  git('init', '-q');
  writeFileSync(join(dir, 'a.md'), '[b](b.md)\n');
  git('add', 'a.md');

  const broken = spawnSync(process.execPath, [script, dir], { encoding: 'utf8' });
  assert.equal(broken.status, 1);
  assert.match(broken.stderr, /a\.md:1: broken link: b\.md/);

  writeFileSync(join(dir, 'b.md'), '');
  const fixed = spawnSync(process.execPath, [script, dir], { encoding: 'utf8' });
  assert.equal(fixed.status, 0);
});
