#!/usr/bin/env node
// Checks that every relative link in the tracked Markdown files points at a
// file that exists. Anchors (#section) are not checked.
// Usage: node scripts/check-links.mjs [repo-root]
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const INLINE =
  /\]\(\s*(<[^<>\n]*>|(?:[^()\s]|\([^()\s]*\))+)(?:\s+(?:"[^"\n]*"|'[^'\n]*'|\([^()\n]*\)))?\s*\)/g;
const REFERENCE = /^ {0,3}\[(?!\^)[^\]\n]+\]:[ \t]*(<[^<>\n]*>|\S+)/g;

// Replaces everything but newlines, so line numbers survive.
const blank = (text) => text.replace(/[^\n]/g, ' ');

function stripFences(text) {
  let fence = null;
  return text
    .split('\n')
    .map((line) => {
      const [, marker, rest] = line.match(/^\s*(`{3,}|~{3,})(.*)$/) ?? [];
      if (fence) {
        if (marker?.startsWith(fence) && !rest.trim()) fence = null;
        return '';
      }
      if (marker && !(marker[0] === '`' && rest.includes('`'))) {
        fence = marker;
        return '';
      }
      return line;
    })
    .join('\n');
}

export function extractLinks(markdown) {
  const text = stripFences(markdown.replace(/\r\n/g, '\n'))
    .replace(/<!--[\s\S]*?-->/g, blank)
    // Code spans may wrap a line but never cross a blank one.
    .replace(/(?<!`)(`+)(?!`)(?:(?!\n\s*\n)[\s\S])*?(?<!`)\1(?!`)/g, blank);

  return text.split('\n').flatMap((line, index) => {
    // Blank out images first, so a linked badge yields both targets.
    const images = [];
    const rest = line.replace(/!\[[^[\]]*\]\([^()]*(?:\([^()]*\)[^()]*)*\)/g, (image) => {
      images.push(...image.matchAll(INLINE));
      return `x${' '.repeat(image.length - 1)}`;
    });
    const matches = [...images, ...rest.matchAll(INLINE), ...rest.matchAll(REFERENCE)];
    return matches
      .sort((a, b) => a.index - b.index)
      .map((match) => ({ line: index + 1, target: match[1].replace(/^<(.*)>$/, '$1') }));
  });
}

function decode(path) {
  try {
    return decodeURIComponent(path);
  } catch {
    return path;
  }
}

function resolves(root, file, target) {
  // A scheme (https:, mailto:) or a protocol-relative URL is not a repo file.
  if (/^([a-z][a-z0-9+.-]*:|\/\/)/i.test(target)) return true;
  const path = decode(target.replace(/[?#].*$/, ''));
  if (!path) return true;
  // GitHub reads a leading slash as the repository root.
  const full = path.startsWith('/') ? join(root, path) : resolve(root, dirname(file), path);
  const inside = relative(root, full);
  const outside = inside === '..' || inside.startsWith(`..${sep}`) || isAbsolute(inside);
  return !outside && existsSync(full);
}

export function findBrokenLinks(root, files) {
  return files.flatMap((file) =>
    extractLinks(readFileSync(join(root, file), 'utf8'))
      .filter(({ target }) => !resolves(resolve(root), file, target))
      .map(({ line, target }) => ({ file, line, target })),
  );
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  const root = resolve(process.argv[2] ?? '.');
  const files = execFileSync('git', ['ls-files', '-z', '--', '*.md'], { cwd: root, encoding: 'utf8' })
    .split('\0')
    .filter((file) => file && existsSync(join(root, file)));
  const broken = findBrokenLinks(root, files);
  for (const { file, line, target } of broken) console.error(`${file}:${line}: broken link: ${target}`);
  console.log(`checked ${files.length} Markdown files, ${broken.length} broken links`);
  process.exitCode = broken.length ? 1 : 0;
}
