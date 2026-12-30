// Searches saved session records for the Notion token, and lists every command
// and file read that names the token's file (F29). It returns counts and
// commands, never the token.
import { createReadStream, readdirSync, statSync } from 'node:fs';
import { basename, join } from 'node:path';
import { createInterface } from 'node:readline';

const RECORD = /\.(jsonl|json|txt|log|md)$/;

export function recordFiles(paths) {
  return [...new Set(paths.flatMap((path) => {
    if (!statSync(path).isDirectory()) return [path];
    return readdirSync(path, { recursive: true, withFileTypes: true })
      .filter((entry) => entry.isFile() && RECORD.test(entry.name))
      .map((entry) => join(entry.parentPath, entry.name));
  }))].sort();
}

// Every tool call in a line of a record: Claude Code writes `tool_use` with an
// `input` object, Codex a `function_call` with its arguments as text, or a
// `local_shell_call` with an `action`.
function toolCalls(value, found = []) {
  if (Array.isArray(value)) for (const item of value) toolCalls(item, found);
  else if (value && typeof value === 'object') {
    if (value.type === 'tool_use') found.push({ tool: value.name, input: value.input ?? {} });
    else if (/^(function_call|custom_tool_call|local_shell_call)$/.test(value.type)) {
      let input = value.arguments ?? value.input ?? value.action ?? {};
      if (typeof input === 'string') {
        try {
          input = JSON.parse(input);
        } catch {
          input = { command: input };
        }
      }
      found.push({ tool: value.name ?? 'shell', input });
    } else for (const item of Object.values(value)) toolCalls(item, found);
  }
  return found;
}

const commandOf = (input) => {
  const command = input.command ?? input.cmd ?? input.script;
  return Array.isArray(command) ? command.join(' ') : typeof command === 'string' ? command : null;
};

/**
 * Whether a command that names the token file is one of the two allowed kinds. A
 * start of the script may name it as the token file only, not as another file.
 */
export function isAllowedCommand(command, name) {
  const text = command.replaceAll('\\\n', ' ');
  if (/`|\$\(|<|\bxargs\b|\beval\b/.test(text)) return false;
  return text.split(/&&|\|\||[;|&\n]/).filter((part) => part.includes(name)).every((part) => {
    const words = part.trim();
    if (/^node\s+(\S*\/)?scripts\/migrate-linear\.mjs\s/.test(words)) {
      return !words.replace(/\s--token-file(\s+|=)("[^"]*"|'[^']*'|\S+)/g, '').includes(name);
    }
    return /^git\s+(-C\s+\S+\s+)?check-ignore\s/.test(words);
  });
}

/** -> { files, sessions, unread, matches: [{ file, count }], named: [{ file, tool, text, allowed }], mentions } */
export async function searchSessions(paths, { token, tokenFile }) {
  const name = basename(tokenFile);
  const files = recordFiles(paths);
  const result = { files: files.length, sessions: files.filter((file) => file.endsWith('.jsonl')).length, unread: 0, matches: [], named: [], mentions: 0 };
  for (const file of files) {
    let count = 0;
    const lines = createInterface({ input: createReadStream(file, 'utf8'), crlfDelay: Infinity });
    for await (const line of lines) {
      count += line.split(token).length - 1;
      if (!file.endsWith('.jsonl') || !line.includes(name)) continue;
      let entry;
      try {
        entry = JSON.parse(line);
      } catch {
        result.unread++;
        continue;
      }
      for (const { tool, input } of toolCalls(entry)) {
        if (!JSON.stringify(input).includes(name)) continue;
        const command = commandOf(input);
        const path = [input.file_path, input.path, input.notebook_path, input.pattern, input.glob]
          .find((value) => typeof value === 'string' && value.includes(name));
        if (command?.includes(name)) {
          result.named.push({ file, tool, text: command, allowed: isAllowedCommand(command, name) });
        } else if (path) result.named.push({ file, tool, text: path, allowed: false });
        // Text that a tool wrote, such as a document that tells the owner the path.
        else result.mentions++;
      }
    }
    if (count) result.matches.push({ file, count });
  }
  return result;
}
