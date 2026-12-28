// Turns what GitHub knows about one pull request into the evidence object the
// decision function reads. Anything that cannot be read is never a pass.
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

/**
 * Review configuration. Both values are an owner decision; override per call.
 * - reviewer: the only login whose reviews count. "[bot]" and case are ignored.
 * - passStates: GitHub review states that count as a pass.
 */
export const DEFAULTS = Object.freeze({
  reviewer: 'chatgpt-codex-connector',
  passStates: Object.freeze(['APPROVED']),
});

const PR_FIELDS = 'number,state,isDraft,headRefName,headRefOid,title,mergeable,statusCheckRollup,reviews,reviewRequests';

const THREADS_QUERY = `query($owner: String!, $name: String!, $number: Int!, $endCursor: String) {
  repository(owner: $owner, name: $name) {
    pullRequest(number: $number) {
      reviewThreads(first: 100, after: $endCursor) {
        totalCount
        pageInfo { hasNextPage endCursor }
        nodes { isResolved }
      }
    }
  }
}`;

const STATES = { OPEN: 'open', MERGED: 'merged', CLOSED: 'closed' };
const MERGEABLE = { MERGEABLE: true, CONFLICTING: false, UNKNOWN: null };
const RUNNING = ['QUEUED', 'IN_PROGRESS', 'WAITING', 'PENDING', 'REQUESTED'];
const FAILED = ['FAILURE', 'TIMED_OUT', 'CANCELLED', 'ACTION_REQUIRED', 'STARTUP_FAILURE', 'ERROR'];

const isText = (v) => typeof v === 'string' && v !== '';
const login = (v) => String(v ?? '').toLowerCase().replace(/\[bot\]$/, '');

function isComplete(pr) {
  return Number.isInteger(pr.number)
    && Object.hasOwn(STATES, pr.state)
    && typeof pr.isDraft === 'boolean'
    && isText(pr.headRefOid)
    && isText(pr.headRefName)
    && typeof pr.title === 'string'
    && Object.hasOwn(MERGEABLE, pr.mergeable)
    && Array.isArray(pr.statusCheckRollup)
    && Array.isArray(pr.reviews)
    && Array.isArray(pr.reviewRequests);
}

function ticketId(pr) {
  for (const text of [pr.headRefName, pr.title]) {
    const match = /(?<![a-z0-9])(eng|nl)-(\d+)(?![a-z0-9])/i.exec(text ?? '');
    if (match) return `${match[1].toUpperCase()}-${match[2]}`;
  }
  return null;
}

// Check runs carry status and conclusion; commit statuses carry only state.
function checkResult(check) {
  if (check?.status && check.status !== 'COMPLETED') {
    return RUNNING.includes(check.status) ? 'pending' : 'unknown';
  }
  const result = check?.status ? check.conclusion : check?.state;
  if (result === 'SUCCESS') return 'passed';
  if (FAILED.includes(result)) return 'failed';
  if (result === 'NEUTRAL' || result === 'SKIPPED') return 'skipped';
  if (result === 'PENDING' || result === 'EXPECTED') return 'pending';
  return 'unknown';
}

function ciEvidence(rollup, head) {
  const results = rollup.map(checkResult);
  const failing = rollup
    .filter((_, i) => results[i] === 'failed')
    .map((check) => check.name || check.context || 'unnamed check');
  // Skipped checks alone ran nothing, so they are "missing", not a pass.
  const state = ['failed', 'unknown', 'pending', 'passed'].find((s) => results.includes(s)) ?? 'missing';
  return { state, sha: state === 'missing' ? null : head, failing: [...new Set(failing)] };
}

function reviewEvidence(pr, { reviewer, passStates }) {
  const wanted = login(reviewer);
  if (pr.reviewRequests.some((r) => login(r?.login ?? r?.slug) === wanted)) {
    return { state: 'running', sha: null };
  }
  const mine = pr.reviews
    .filter((r) => login(r?.author?.login) === wanted && r.state !== 'PENDING')
    .sort((a, b) => String(a.submittedAt).localeCompare(String(b.submittedAt)));
  let latest = mine.at(-1);
  if (!latest) return { state: 'missing', sha: null };

  // As on GitHub, a later comment does not withdraw a request for changes.
  if (latest.state === 'COMMENTED') {
    const verdict = mine.findLast((r) => r.state !== 'COMMENTED');
    if (verdict?.state === 'CHANGES_REQUESTED' && verdict.commit?.oid === latest.commit?.oid) latest = verdict;
  }

  const sha = latest.commit?.oid || null;
  if (latest.state === 'DISMISSED') return { state: 'missing', sha: null };
  if (!sha) return { state: 'errored', sha };
  if (passStates.includes(latest.state)) return { state: 'passed', sha };
  if (['APPROVED', 'CHANGES_REQUESTED', 'COMMENTED'].includes(latest.state)) return { state: 'changes_requested', sha };
  return { state: 'errored', sha };
}

// Accepts one GraphQL response, or every page of a paginated one.
function threadEvidence(json) {
  const pages = [json].flat();
  const threads = pages.map((p) => p?.data?.repository?.pullRequest?.reviewThreads);
  const nodes = threads.flatMap((t) => t?.nodes ?? []);
  const complete = pages.length > 0
    && pages.every((p) => !p?.errors)
    && threads.every((t) => Array.isArray(t?.nodes))
    && threads.at(-1).pageInfo?.hasNextPage === false
    && threads.at(-1).totalCount === nodes.length
    && nodes.every((n) => typeof n?.isResolved === 'boolean');
  return { complete, unresolved: nodes.filter((n) => n?.isResolved === false).length };
}

/**
 * Pure. `prJson` is `gh pr view --json` output and `threadsJson` the GraphQL
 * reviewThreads response; pass null for whichever could not be read.
 */
export function normalize(prJson, threadsJson, tracker = {}, config = {}) {
  const pr = prJson ?? {};
  const review = { ...DEFAULTS, ...config };
  const threads = threadEvidence(threadsJson);
  const ok = isComplete(pr) && threads.complete;
  const head = isText(pr.headRefOid) ? pr.headRefOid : null;

  return {
    ticket: ticketId(pr),
    pr: Number.isInteger(pr.number) ? pr.number : null,
    state: STATES[pr.state] ?? 'open',
    draft: pr.isDraft === true,
    head,
    mergeable: MERGEABLE[pr.mergeable] ?? null,
    writerActive: tracker.writerActive ?? false,
    transfer: tracker.transfer ?? false,
    ci: ok ? ciEvidence(pr.statusCheckRollup, head) : { state: 'unknown', sha: null, failing: [] },
    review: ok ? reviewEvidence(pr, review) : { state: 'errored', sha: null },
    threads: { unresolved: threads.unresolved },
    fixes: { used: 0, cap: 2, ...tracker.fixes },
    access: ok ? 'ok' : 'missing',
  };
}

const runGh = async (args) =>
  (await promisify(execFile)('gh', args, { maxBuffer: 32 * 1024 * 1024 })).stdout;

/**
 * Reads one pull request of the repository in the current directory and
 * normalizes it. `config` takes the review settings, plus `gh` to stub the CLI.
 */
export async function collect(prNumber, tracker, config = {}) {
  if (!Number.isInteger(prNumber) || prNumber < 1) throw new TypeError('prNumber must be a positive integer');
  const { gh = runGh, ...review } = config;
  const read = async (args) => {
    try {
      return JSON.parse(await gh(args));
    } catch {
      return null;
    }
  };
  const [pr, threads] = await Promise.all([
    read(['pr', 'view', String(prNumber), '--json', PR_FIELDS]),
    read([
      'api', 'graphql', '--paginate', '--slurp',
      '-F', 'owner={owner}', '-F', 'name={repo}', '-F', `number=${prNumber}`,
      '-f', `query=${THREADS_QUERY}`,
    ]),
  ]);
  return normalize(pr ?? { number: prNumber }, threads, tracker, review);
}
