// Turns what GitHub knows about one pull request into the evidence object the
// decision function reads. Anything that cannot be read is never a pass.
import { execFile } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';
import { promisify } from 'node:util';

/**
 * Which check run is the review; override per call. The reviewer never approves:
 * its findings are review threads, so a successful run is the pass and
 * `threads.unresolved` carries what it found.
 * - reviewCheck: the check run's name.
 * - reviewWorkflow: the workflow it belongs to; null accepts any. No run of this
 *   workflow counts as CI: its other jobs answer comments, not judge the code.
 */
export const DEFAULTS = Object.freeze({
  reviewCheck: 'review',
  reviewWorkflow: 'Claude',
});

// Long enough for GitHub to finish computing mergeability, which the first read starts.
const MERGEABLE_RETRY_MS = 3000;

const PR_FIELDS = 'number,state,isDraft,headRefName,headRefOid,title,mergeable,statusCheckRollup';

const THREADS_QUERY = `query($owner: String!, $name: String!, $number: Int!, $endCursor: String) {
  repository(owner: $owner, name: $name) {
    pullRequest(number: $number) {
      reviewThreads(first: 100, after: $endCursor) {
        totalCount
        pageInfo { hasNextPage endCursor }
        nodes { isResolved comments(first: 1) { nodes { url originalCommit { oid } } } }
      }
    }
  }
}`;

const STATES = { OPEN: 'open', MERGED: 'merged', CLOSED: 'closed' };
const MERGEABLE = { MERGEABLE: true, CONFLICTING: false, UNKNOWN: null };
const RUNNING = ['QUEUED', 'IN_PROGRESS', 'WAITING', 'PENDING', 'REQUESTED'];
const FAILED = ['FAILURE', 'TIMED_OUT', 'CANCELLED', 'ACTION_REQUIRED', 'STARTUP_FAILURE', 'ERROR'];

const isText = (v) => typeof v === 'string' && v !== '';

function isComplete(pr) {
  return Number.isInteger(pr.number)
    && Object.hasOwn(STATES, pr.state)
    && typeof pr.isDraft === 'boolean'
    && isText(pr.headRefOid)
    && isText(pr.headRefName)
    && typeof pr.title === 'string'
    && Object.hasOwn(MERGEABLE, pr.mergeable)
    && Array.isArray(pr.statusCheckRollup);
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

const isReviewRun = (check, { reviewCheck, reviewWorkflow }) =>
  check?.name === reviewCheck && (!reviewWorkflow || check.workflowName === reviewWorkflow);

const isReviewWorkflowRun = (check, settings) =>
  isReviewRun(check, settings)
  || (Boolean(settings.reviewWorkflow) && check?.workflowName === settings.reviewWorkflow);

// The rollup only holds runs for the head commit, so every sha here is the head.
function reviewEvidence(runs, head) {
  // A skipped job reviewed nothing: the workflow also runs on events that do not review.
  const real = runs.filter((r) => !['SKIPPED', 'NEUTRAL'].includes(r.conclusion));
  if (real.length === 0) return { state: 'missing', sha: null };
  if (real.some((r) => r.status !== 'COMPLETED')) return { state: 'running', sha: null };
  const latest = real
    .toSorted((a, b) => String(a.startedAt).localeCompare(String(b.startedAt)))
    .at(-1);
  return { state: latest.conclusion === 'SUCCESS' ? 'passed' : 'errored', sha: head };
}

// Accepts one GraphQL response, or every page of a paginated one. `older` has the url of each
// open thread that began on another commit than the head; one that does not say is left out.
function threadEvidence(json, head) {
  const pages = [json].flat();
  const threads = pages.map((p) => p?.data?.repository?.pullRequest?.reviewThreads);
  const nodes = threads.flatMap((t) => t?.nodes ?? []);
  const complete = pages.length > 0
    && pages.every((p) => !p?.errors)
    && threads.every((t) => Array.isArray(t?.nodes))
    && threads.at(-1).pageInfo?.hasNextPage === false
    && threads.at(-1).totalCount === nodes.length
    && nodes.every((n) => typeof n?.isResolved === 'boolean');
  const open = nodes.filter((n) => n?.isResolved === false);
  const older = open
    .map((n) => n.comments?.nodes?.[0])
    .filter((first) => isText(first?.url) && isText(first.originalCommit?.oid) && first.originalCommit.oid !== head)
    .map((first) => first.url);
  return { complete, unresolved: open.length, older };
}

/**
 * Pure. `prJson` is `gh pr view --json` output and `threadsJson` the GraphQL
 * reviewThreads response; pass null for whichever could not be read.
 */
export function normalize(prJson, threadsJson, tracker = {}, config = {}) {
  const pr = prJson ?? {};
  const settings = { ...DEFAULTS, ...config };
  const rollup = Array.isArray(pr.statusCheckRollup) ? pr.statusCheckRollup : [];
  const reviewRuns = rollup.filter((check) => isReviewRun(check, settings));
  const head = isText(pr.headRefOid) ? pr.headRefOid : null;
  const threads = threadEvidence(threadsJson, head);
  const ok = isComplete(pr) && threads.complete;

  return {
    ticket: ticketId(pr),
    pr: Number.isInteger(pr.number) ? pr.number : null,
    state: STATES[pr.state] ?? 'open',
    draft: pr.isDraft === true,
    head,
    mergeable: MERGEABLE[pr.mergeable] ?? null,
    writerActive: tracker.writerActive ?? false,
    transfer: tracker.transfer ?? false,
    ci: ok
      ? ciEvidence(rollup.filter((check) => !isReviewWorkflowRun(check, settings)), head)
      : { state: 'unknown', sha: null, failing: [] },
    review: ok ? reviewEvidence(reviewRuns, head) : { state: 'errored', sha: null },
    threads: { unresolved: threads.unresolved, older: threads.older },
    fixes: { used: 0, cap: 2, ...tracker.fixes },
    access: ok ? 'ok' : 'missing',
  };
}

const runGh = async (args) =>
  (await promisify(execFile)('gh', args, { maxBuffer: 32 * 1024 * 1024 })).stdout;

/**
 * Reads one pull request of the repository in the current directory and
 * normalizes it. `config` takes the review settings, plus `gh` and `sleep` to
 * stub the CLI and the clock.
 */
export async function collect(prNumber, tracker, config = {}) {
  if (!Number.isInteger(prNumber) || prNumber < 1) throw new TypeError('prNumber must be a positive integer');
  const { gh = runGh, sleep = delay, ...settings } = config;
  const read = async (args) => {
    try {
      return JSON.parse(await gh(args));
    } catch {
      return null;
    }
  };
  const view = () => read(['pr', 'view', String(prNumber), '--json', PR_FIELDS]);
  let [pr, threads] = await Promise.all([
    view(),
    read([
      'api', 'graphql', '--paginate', '--slurp',
      '-F', 'owner={owner}', '-F', 'name={repo}', '-F', `number=${prNumber}`,
      '-f', `query=${THREADS_QUERY}`,
    ]),
  ]);
  // GitHub computes mergeability lazily. Ask once more; a failed re-read keeps the first.
  if (pr?.state === 'OPEN' && pr.mergeable === 'UNKNOWN') {
    await sleep(MERGEABLE_RETRY_MS);
    pr = (await view()) ?? pr;
  }
  return normalize(pr ?? { number: prNumber }, threads, tracker, settings);
}
