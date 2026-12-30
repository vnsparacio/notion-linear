#!/usr/bin/env node
// Moves Linear tickets to Notion: makes the record, creates the rows, compares
// them. The rules are in docs/migration-plan.md. It never contacts Linear: an
// agent reads it through a connector and saves the pages as they come.
//
// The dry run, which writes nothing to Notion and needs no token:
//   fields                                            what to ask the connector for
//   source   --pages <folder> --source <file>         saved pages to one source file
//   build    --source <file> --record <file>          the record, its report and checksum
//   approve  --record <file> --checksum <sha256>      by the owner alone, at a terminal
//   unchanged --pages <folder> --record <file> --checksum <sha256>   is Linear as it was?
//
// With the token:
//   reach    --token-file <file>                      list what the token reaches
//   trial    --token-file <file> --record <file> --checksum <sha256>
//   run      --token-file <file> --record <file> --checksum <sha256> [--again <Linear ID>]...
//   undo     --token-file <file> --record <file> --checksum <sha256>
//   sessions --token-file <file> --in <file or folder> [--in ...]
//   revoked  --token-file <file>                      confirm that Notion refuses it
//
// `run` starts only with a record that the owner approved. --again names a ticket
// whose row the owner moved to the trash, to have it created again.
//
// Teams, projects, repositories, statuses and labels are in `migration` of the
// git-ignored config/notion.local.json, or of the file given with --config. The
// form is that of scripts/test/fixtures/notion-migration/config.json. `build`
// refuses statuses that are not those of the table in docs/migration-plan.md, or
// in the plan given with --plan.
//
// The token's only way in is the path of a git-ignored file. There is no option
// or variable for the value, and nothing prints it.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { howToApprove, readApproval, whyNotApprovable, writeApproval } from './migration/approval.mjs';
import { buildRecord, checksum, whyNotKeep } from './migration/record.mjs';
import { compareStatuses } from './migration/plan.mjs';
import { reportText } from './migration/report.mjs';
import { runMigration } from './migration/run.mjs';
import { createClient, createRows, isRefused, reach, readToken, requireReach, setRelations, Stop, undoRows } from './migration/notion.mjs';
import { searchSessions } from './migration/sessions.mjs';
import { SELECT, buildSource, compareRead, readPages } from './migration/source.mjs';

const PATH_ONLY = 'The token is only ever read from a file: give the path of that file with --token-file. '
  + 'Its value is not accepted as an argument, in the environment or through a pipe. No request was made.';
const NEEDS = {
  fields: [], source: ['pages', 'source'], build: ['source', 'record'], approve: ['record', 'checksum'], unchanged: ['pages', 'record', 'checksum'],
  run: ['token-file', 'record', 'checksum'], reach: ['token-file'], trial: ['token-file', 'record', 'checksum'],
  undo: ['token-file', 'record', 'checksum'], sessions: ['token-file', 'in'], revoked: ['token-file'],
};
const looksLikeToken = (value) => /(^|[^A-Za-z0-9])(ntn_|secret_)[A-Za-z0-9_]{8,}/.test(value ?? '');

// Until the token is read there is nothing to hide, and afterwards everything
// that leaves the script goes through here.
let hide = String;
const say = (text) => console.log(hide(text));
function fail(error) {
  console.error(hide(error instanceof Stop ? error.message : `migrate-linear: ${error?.message ?? 'unknown fault'}`));
  process.exit(1);
}
process.on('uncaughtException', fail);
process.on('unhandledRejection', fail);

function save(path, value) {
  const text = `${JSON.stringify(value, null, 2)}\n`;
  if (hide(text) !== text) throw new Error('a file would have held the token, so it was not written');
  writeFileSync(path, text, { mode: 0o600 });
}

// The parser's own message quotes the text, and a file named by mistake can be
// the token's.
function parseJson(text, name) {
  try {
    return JSON.parse(text);
  } catch {
    throw new Stop(`${name} is not JSON. None of its text is shown, because it could be another file than was meant.`);
  }
}

function options() {
  // Arguments are never repeated in a message: one of them could be the token.
  const args = process.argv.slice(2);
  if (args.some(looksLikeToken)) throw new Stop(PATH_ONLY);
  for (const [name, value] of Object.entries(process.env)) {
    if (value && (looksLikeToken(value) || /^NOTION_\w*(TOKEN|KEY|SECRET)$/i.test(name))) {
      throw new Stop(`${PATH_ONLY}\nRemove the environment variable ${name}.`);
    }
  }
  let parsed;
  try {
    parsed = parseArgs({
      args, allowPositionals: true,
      options: {
        'token-file': { type: 'string' }, record: { type: 'string' }, source: { type: 'string' }, checksum: { type: 'string' }, pages: { type: 'string' }, again: { type: 'string', multiple: true },
        config: { type: 'string' }, plan: { type: 'string' }, date: { type: 'string' }, 'stand-in': { type: 'string' }, in: { type: 'string', multiple: true },
      },
    });
  } catch {
    throw new Stop(`An argument is not known. ${PATH_ONLY}`);
  }
  const [command, ...more] = parsed.positionals;
  if (parsed.values.again && command !== 'run') throw new Stop('Only run takes --again.');
  if (!Object.hasOwn(NEEDS, command ?? '') || more.length) throw new Stop(`Commands: ${Object.keys(NEEDS).join(', ')}. ${PATH_ONLY}`);
  for (const name of NEEDS[command]) {
    if (!parsed.values[name]?.length) throw new Stop(name === 'token-file' ? PATH_ONLY : `${command} needs --${name}.`);
  }
  return { command, ...parsed.values };
}

function connect(given) {
  const token = readToken(resolve(given['token-file']));
  const client = createClient({ token, ...(given['stand-in'] && { base: given['stand-in'], wait: async () => {} }) });
  hide = client.hide;
  return { client, token };
}

function readConfig(given) {
  const here = dirname(fileURLToPath(import.meta.url));
  const main = () => dirname(execFileSync('git', ['-C', here, 'rev-parse', '--path-format=absolute', '--git-common-dir'], { encoding: 'utf8' }).trim());
  const config = parseJson(readFileSync(given.config ?? join(main(), 'config/notion.local.json'), 'utf8'), 'The config file');
  return { tickets: config.tickets?.data_source_id, projects: config.projects?.data_source_id, rules: config.migration };
}

function readRecord(given, kind) {
  const path = resolve(given.record);
  const reason = whyNotKeep(path, { durable: true });
  if (reason) throw new Stop(`The record cannot be used from there: ${reason}.`);
  if (!existsSync(path)) throw new Stop('There is no record at that path.');
  const text = readFileSync(path, 'utf8');
  if (checksum(text) !== given.checksum) throw new Stop('The record is not the one whose checksum was given. Nothing was written.');
  const record = parseJson(text, 'The record');
  if (kind && record.kind !== kind) throw new Stop(`This record is for the ${record.kind}, not for the ${kind}. Nothing was written.`);
  return { path, record };
}

const approvalOf = (path) => `${path}.approval.json`;
const beforeOf = (path) => `${path}.before.json`;

// Which row was made for which ticket, beside the record. A restart reads it.
function openJournal(path) {
  const file = `${path}.rows.json`;
  const journal = existsSync(file) ? parseJson(readFileSync(file, 'utf8'), 'The list of rows beside the record') : {};
  return {
    rows: {}, projects: {}, replaced: {}, pending: null, pendingProject: null, ...journal, file,
    save() {
      const { rows, projects, replaced, pending, pendingProject } = this;
      save(file, { rows, projects, replaced, pending, pendingProject });
    },
  };
}

const COMMANDS = {
  fields() {
    say(JSON.stringify(SELECT, null, 2));
  },

  source(given) {
    const path = resolve(given.source);
    const reason = whyNotKeep(path, { durable: true });
    if (reason) throw new Stop(`The source cannot be kept there: ${reason}.`);
    if (existsSync(path)) throw new Stop('There is a source at that path already. It is never written over.');
    const pages = readPages(resolve(given.pages));
    const source = buildSource(pages);
    save(path, source);
    for (const [team, issues] of Object.entries(pages.teams)) say(`${team}: ${issues.length} ticket(s)`);
    say(`${source.tickets.length} ticket(s) and ${source.linearProjects.length} Linear project(s), read between ${source.read.from} and ${source.read.to}\nSource: ${path}`);
  },

  build(given) {
    const path = resolve(given.record);
    const reason = whyNotKeep(path, { durable: true });
    if (reason) throw new Stop(`The record cannot be kept there: ${reason}.`);
    if (existsSync(path)) throw new Stop('There is a record at that path already. It is never written over.');
    const source = parseJson(readFileSync(given.source, 'utf8'), 'The source');
    const { rules } = readConfig(given);
    if (!rules) throw new Stop('The config has no part "migration".');
    compareStatuses(rules.statuses, readFileSync(given.plan ?? new URL('../docs/migration-plan.md', import.meta.url), 'utf8'));
    // The date on which Linear was read. The trial's source has none.
    const date = given.date ?? (source.read?.from ?? new Date().toISOString()).slice(0, 10);
    const problems = [];
    const record = buildRecord(source, date, rules, source.kind === 'run' ? { problems } : {});
    save(path, record);
    const changes = record.tickets.reduce((sum, ticket) => sum + ticket.changes.length, 0);
    const sections = record.projects.filter(({ section }) => section).length;
    say(`${record.tickets.length} ticket(s) and ${sections} project section(s), for the ${record.kind}. ${changes} passage(s) of text changed by the rules.`);
    say(`Record: ${path}\nChecksum: ${checksum(readFileSync(path, 'utf8'))}`);
    if (record.kind !== 'run') return;
    const report = `${path}.report.md`;
    const text = reportText(record, rules);
    if (hide(text) !== text) throw new Error('a file would have held the token, so it was not written');
    writeFileSync(report, text, { mode: 0o600 });
    say(`Report: ${report}`);
    const kinds = {};
    for (const { kind } of problems) kinds[kind] = (kinds[kind] ?? 0) + 1;
    for (const [kind, count] of Object.entries(kinds)) say(`Without a rule, ${kind}: ${count}`);
    if (problems.length) throw new Stop(`The dry run stops: ${problems.length} item(s) have no rule. The report lists them. This record cannot be approved.`);
    say(howToApprove(path, checksum(readFileSync(path, 'utf8'))));
  },

  async approve(given) {
    const { path, record } = readRecord(given, 'run');
    if (!process.stdin.isTTY || !process.stdout.isTTY) throw new Stop(howToApprove(path, given.checksum));
    const reason = whyNotApprovable(record);
    if (reason) throw new Stop(`This record cannot be approved: ${reason}.`);
    say(`${record.tickets.length} ticket(s), ${record.projects.filter(({ page }) => !page).length} new project row(s). Report: ${path}.report.md`);
    const ask = createInterface({ input: process.stdin, output: process.stdout });
    const typed = await ask.question('To approve this record, type the first 8 characters of its checksum: ');
    ask.close();
    writeApproval(approvalOf(path), given.checksum, typed);
    say('Approved. The run can be started with this record.');
  },

  unchanged(given) {
    const { record } = readRecord(given, 'run');
    const differences = compareRead(readPages(resolve(given.pages)), record);
    for (const { id, what } of differences) say(`${id}: ${what}`);
    if (differences.length) throw new Stop(`Linear is not as it was at the dry run: ${differences.length} difference(s).`);
    say(`The same ${record.tickets.length} ticket(s), each with the same last-updated time as at the dry run.`);
  },

  async run(given) {
    const { path, record } = readRecord(given, 'run');
    if (!readApproval(approvalOf(path), given.checksum)) throw new Stop(`The owner has not approved this record. Nothing was started.\n${howToApprove(path, given.checksum)}`);
    const reason = whyNotApprovable(record);
    if (reason) throw new Stop(`This record cannot be used: ${reason}. Nothing was started.`);
    const config = readConfig(given);
    const { client } = connect(given);
    const journal = openJournal(path);
    let result;
    try {
      result = await runMigration(client, config, record, journal, { again: given.again, files: { before: beforeOf(path), save }, say });
    } catch (error) {
      if (error.result) save(`${path}.formatting.json`, error.result.formatting);
      throw error;
    }
    save(`${path}.formatting.json`, result.formatting);
    say(`${result.projects.created} project row(s) created, ${result.projects.written} section(s) written`);
    say(`${result.created} created, ${result.found} there before, ${result.relations} relation(s) set`);
    say(`${result.formatting.length} formatting difference(s), listed in ${path}.formatting.json`);
    for (const { linearId, properties } of result.extra) say(`${linearId}: not set by the script, but filled: ${properties.join(', ')}`);
    for (const [name, counts] of Object.entries(result.counts)) say(`Rows by ${name}: ${Object.entries(counts).map(([value, count]) => `${value} ${count}`).join(', ')}`);
    if (result.connection.length) say(`Added by Notion's GitHub connection during the run, which is no fault:\n${result.connection.map((line) => `  ${line}`).join('\n')}`);
    if (result.faults.length) throw new Stop(`The check after the run failed:\n${result.faults.map((fault) => `  ${fault}`).join('\n')}`);
    say('Every row agrees with the record. Projects and what the token reaches are as the record says.');
    say(`The re-authorization list and the list of files are in ${path}.report.md`);
  },

  async reach(given) {
    const { client } = connect(given);
    const { missing, inside, outside } = await reach(client, readConfig(given));
    say(`Tickets: ${missing.includes('tickets') ? 'NOT reached' : 'reached'}\nProjects: ${missing.includes('projects') ? 'NOT reached' : 'reached'}`);
    say(`The two and what is inside them: ${inside} item(s) listed\nAnything else: ${outside.length} item(s)`);
    for (const item of outside) say(`  ${item.type} ${item.id} ${item.title}`);
    if (missing.length || outside.length) throw new Stop('The access is not right. The script will not write with this token.');
    say('The access is right, as far as Notion\'s search shows. Search can miss something, so also read the list under Content access.');
  },

  async trial(given) {
    const config = readConfig(given);
    const { path, record } = readRecord(given, 'trial');
    const { client } = connect(given);
    await requireReach(client, config);
    const journal = openJournal(path);
    let result;
    try {
      result = await createRows(client, config, record, journal, { say });
      const relations = await setRelations(client, record, journal);
      say(`${result.created} created, ${result.found} there before, ${relations} relation(s) set. Every row agrees with the record in content.`);
    } catch (error) {
      result = error.result;
      throw error;
    } finally {
      if (result) {
        save(`${path}.formatting.json`, result.formatting);
        say(`${result.formatting.length} formatting difference(s), listed in ${path}.formatting.json`);
        for (const { linearId, properties } of result.extra) say(`${linearId}: not set by the script, but filled: ${properties.join(', ')}`);
      }
    }
  },

  async undo(given) {
    const config = readConfig(given);
    const { path, record } = readRecord(given);
    const { client } = connect(given);
    await requireReach(client, config);
    const { trashed, others } = await undoRows(client, config, record);
    say(`${trashed} row(s) moved to the trash.`);
    const { file } = openJournal(path);
    // A later start must not take a trashed row for one that is there.
    const now = Date.now();
    for (const kept of [file, beforeOf(path)]) if (existsSync(kept)) renameSync(kept, `${kept}.undone-${now}`);
    if (record.kind === 'run') {
      const named = record.projects.filter(({ page, section }) => !page || section)
        .map(({ name, page }) => `  "${name}": ${page ? 'delete its "From Linear" section' : 'move the row to the trash, once no other ticket is related to it'}`);
      say(`Left for the owner to do by hand, on the project rows:\n${named.join('\n')}`);
    }
    if (others.length) throw new Stop(`${others.length} row(s) with a Linear ID are not from this record and were left: ${others.join(', ')}`);
  },

  async sessions(given) {
    const { token } = connect(given);
    const found = await searchSessions(given.in.map((path) => resolve(path)), { token, tokenFile: resolve(given['token-file']) });
    if (!found.sessions) throw new Stop('No session record (.jsonl) was found there, so nothing was searched.');
    const matches = found.matches.reduce((sum, { count }) => sum + count, 0);
    say(`Session records searched: ${found.sessions}, and ${found.files - found.sessions} other file(s)\nToken found: ${matches} time(s)`);
    for (const { file, count } of found.matches) say(`  ${count} in ${file}`);
    say(`Commands and file reads that name the token file: ${found.named.length}`);
    for (const { tool, text, allowed } of found.named) {
      // Hidden before the cut: a cut can leave a part of the token that `say` does not know.
      say(`  ${allowed ? 'allowed    ' : 'NOT ALLOWED'} ${tool}: ${hide(text.replace(/\s+/g, ' ')).slice(0, 300)}`);
    }
    say(`Other tool calls whose text mentions it: ${found.mentions}\nLines that could not be read: ${found.unread}`);
    if (matches || found.unread || found.named.some(({ allowed }) => !allowed)) {
      throw new Stop('This is not clean. If the token was exposed, stop the work and have the owner revoke it now.');
    }
  },

  async revoked(given) {
    const { client } = connect(given);
    if (!await isRefused(client)) throw new Stop('Notion still accepts the token. Do not delete the file yet.');
    say('Notion refuses the token as unauthorized. The owner can delete the file now.');
  },
};

try {
  const given = options();
  await COMMANDS[given.command](given);
} catch (error) {
  fail(error);
}
