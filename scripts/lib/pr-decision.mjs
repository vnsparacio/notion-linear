// Decides what happens next to a pull request, from evidence alone.
// Pure: no I/O, no clock, no state. The evidence contract is shared with the collector.
import { OWNER_DECISION, show } from './review-policy.mjs';

const result = (next, reason) => ({ next, reason });

/**
 * The first matching rule wins, so the order of these blocks is part of the behaviour.
 * @returns {{ next: 'closed'|'hold'|'needs-human'|'fix'|'wait'|'verify'|'merge-ready', reason: string }}
 */
export function decide(evidence) {
  const { state, draft, head, mergeable, writerActive, transfer, ci, review, threads, findings, ownerRisks, fixes, access } =
    evidence;

  // 1. Finished pull requests need nothing.
  if (state === 'merged' || state === 'closed') return result('closed', state);

  // 2. Someone else has it, or it is not ready to be looked at.
  if (transfer) return result('hold', 'transfer');
  if (writerActive) return result('hold', 'writer-active');
  if (draft) return result('hold', 'draft');

  // 3. The evidence cannot be trusted.
  if (access === 'missing') return result('needs-human', 'access-missing');
  if (ci.state === 'unknown') return result('needs-human', 'ci-unknown');

  // 4. Something on the current head needs a repair. A failure on an old commit does not count.
  // Threads count once this head has a review of its own: a fix does not close its thread, so
  // before that they may describe what the last push repaired. After it, a thread is still a
  // finding unless the review passed, every one is from an earlier commit and no finding is open.
  const ciFailed = ci.state === 'failed' && ci.sha === head;
  const reviewed = review.sha === head && !['missing', 'errored', 'running'].includes(review.state);
  const onlyOlder = review.state === 'passed' && threads.older?.length === threads.unresolved;
  const openFindings = findings ?? [];

  // Except when everything else is finished and the report on this head found nothing wrong, only
  // risks for the owner to decide. No worker can settle those, so they cost no fix round.
  const finished = ci.state === 'passed' && ci.sha === head
    && review.state === 'passed' && review.sha === head && mergeable === true;
  if (finished && threads.unresolved > 0 && openFindings.length === 0 && ownerRisks?.length > 0) {
    return result('needs-human', OWNER_DECISION);
  }

  if (ciFailed || (reviewed && threads.unresolved > 0 && (!onlyOlder || openFindings.length > 0))) {
    if (fixes.used >= fixes.cap) return result('needs-human', 'fix-cap-reached');
    if (ciFailed) return result('fix', 'ci-failed');
    // Older threads alone are no defect, so the finding is the reason, worded as in the policy.
    return result('fix', onlyOlder ? `finding: ${openFindings.map(show).join(', ')}` : 'unresolved-threads');
  }

  // 5. Results are still coming.
  if (ci.state === 'pending') return result('wait', 'ci-pending');
  if (review.state === 'running') return result('wait', 'review-running');

  // 6. Results are absent or describe another commit.
  if (review.state === 'missing' || review.state === 'errored') {
    return result('verify', `review-${review.state}`);
  }
  if (review.sha !== head) return result('verify', 'review-stale');
  if (ci.sha !== head) return result('verify', 'ci-stale');

  // 7. The review of this head passed over threads from earlier commits. Another fix round or
  // another review would change nothing: someone has to resolve them.
  if (threads.unresolved > 0) return result('needs-human', 'resolve-threads');

  // 8. Everything is current and passing. Rule 6 has already matched both shas to the head.
  if (
    ci.state === 'passed' &&
    review.state === 'passed' &&
    threads.unresolved === 0 &&
    mergeable === true
  ) {
    return result('merge-ready', 'all-checks-passed');
  }

  // 9. Any other state stays blocked.
  return result('needs-human', 'unclassified');
}

/** One status line, for example `ENG-17 PR #42 head=a1b2c3d ci=failed fixes=2/2 next=needs-human`. */
export function formatLine(evidence, decision) {
  const { ticket, pr, head, ci, fixes } = evidence;
  const line = `PR #${pr} head=${head.slice(0, 7)} ci=${ci.state} fixes=${fixes.used}/${fixes.cap} next=${decision.next}`;
  return ticket ? `${ticket} ${line}` : line;
}
