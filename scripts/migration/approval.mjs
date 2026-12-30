// The owner's approval of one record, kept beside it. It names the record by its
// checksum, so it is worth nothing for any other. Only the owner gives it, at a
// terminal: see `approve` in scripts/migrate-linear.mjs.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { codeSum } from './record.mjs';

const SHOWN = 8;
export const howToApprove = (path, sum) => 'The owner gives the approval, in a terminal window of their own, after reading the report beside the record:\n'
  + `  node scripts/migrate-linear.mjs approve --record ${path} --checksum ${sum}\n`
  + 'It asks for the first characters of the checksum. An agent never runs it and never writes the file it makes.';

/** Null if the owner can approve the record, else why not. */
export function whyNotApprovable(record) {
  if (record.kind !== 'run') return 'it is a record of the trial';
  if (record.problems.length) return `${record.problems.length} item(s) have no rule. The report lists them, and the owner settles each one first`;
  if (record.code !== codeSum()) return 'the code that builds the record has changed since it was made, so the dry run has to be made again';
  return null;
}

export function writeApproval(file, sum, typed) {
  if (typed.trim() !== sum.slice(0, SHOWN)) throw new Error('That is not the start of the checksum. The record is not approved.');
  writeFileSync(file, `${JSON.stringify({ checksum: sum, approvedAt: new Date().toISOString() }, null, 2)}\n`, { mode: 0o600 });
}

/** The approval of the record with this checksum, or null. */
export function readApproval(file, sum) {
  if (!existsSync(file)) return null;
  try {
    const approval = JSON.parse(readFileSync(file, 'utf8'));
    return approval.checksum === sum && approval.approvedAt ? approval : null;
  } catch {
    return null;
  }
}
