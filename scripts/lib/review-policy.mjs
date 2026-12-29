// Decides whether a merge-ready pull request may be recommended to the owner.
// Pure, and it only reports: nothing here merges, or changes who may.

/**
 * Every decision, loosest first. The policy may move a pull request to the
 * right, never to the left. It moves only `merge-ready`, and an owner decision,
 * which is as finished: each of the others already keeps the pull request
 * from merging and carries an action (request a review, repair, ask the owner)
 * that replacing it would lose.
 */
export const STRICTNESS = Object.freeze([
  'merge-ready', 'verify', 'wait', 'fix', 'needs-human', 'hold', 'closed',
]);

/** The reason of a finished pull request whose review left only risks for the owner to decide. */
export const OWNER_DECISION = 'owner-decision';

const isText = (v) => typeof v === 'string' && v.trim() !== '';
const isPresent = (v) => v !== undefined && v !== null;

// Paths and ids are written by whoever opened the pull request. Anything unusual is
// quoted and escaped, so it can forge neither a second line nor another field.
export const show = (value) => (/^[\w./@+ -]+$/.test(value)
  ? value
  : JSON.stringify(String(value)).replace(/[^\x20-\x7e]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`));

// `none` only when the ticket says so and nothing contradicts it. Silence is `missing`.
function specState(spec) {
  const given = isPresent(spec?.pin) || isPresent(spec?.requirements) || isPresent(spec?.changed);
  if (spec?.required === false && !isPresent(spec.pin) && !isPresent(spec.requirements) && spec.changed !== true) {
    return 'none';
  }
  return given ? 'given' : 'missing';
}

const hasRequirements = (spec) =>
  Array.isArray(spec?.requirements) && spec.requirements.length > 0 && spec.requirements.every(isText);

function missingSpec(spec) {
  const state = specState(spec);
  if (state === 'none') return [];
  if (state === 'missing') return ['spec-missing'];
  return [
    !/^[0-9a-f]{40}$/.test(spec.pin ?? '') && 'spec-pin-missing',
    !hasRequirements(spec) && 'spec-requirements-missing',
    typeof spec.changed !== 'boolean' && 'spec-change-unknown',
  ];
}

// `decide` already stops these. They are checked again so that a recommendation never
// rests on another module having looked. A failure on the head is a repair, not a gap.
function missingEvidence({ access, head, ci, review }) {
  if (access === 'missing') return ['access-missing'];
  const ran = ci.state === 'passed' || ci.state === 'failed';
  return [
    !ran && `ci-${ci.state}`,
    ran && ci.sha !== head && 'ci-stale',
    review.state !== 'passed' && `review-${review.state}`,
    review.state === 'passed' && review.sha !== head && 'review-stale',
  ];
}

function defects({ head, ci, threads, findings }) {
  return [
    ci.state === 'failed' && ci.sha === head && 'ci-failed',
    threads.unresolved > 0 && 'unresolved-threads',
    ...(findings ?? []).map((finding) => `finding: ${show(finding)}`),
  ];
}

// The Owner cell of the pinned spec, which says who records an id's result.
const ownerOf = (spec, id) => (spec.owners && Object.hasOwn(spec.owners, id) ? spec.owners[id] : undefined);

// An id is covered by a named check that passed on exactly this head, and by none that did not.
// A reviewer's result comes from its report alone. An id it shares with another owner needs both.
function uncovered(spec, head, reviewerPassed) {
  if (specState(spec) !== 'given' || !hasRequirements(spec)) return [];
  const entries = Array.isArray(spec.coverage) ? spec.coverage : [];
  const passed = Array.isArray(reviewerPassed) ? reviewerPassed : [];
  const ids = spec.requirements.filter((id) => {
    const owner = ownerOf(spec, id);
    if (!isText(owner)) return true;
    const onHead = entries.filter((entry) => entry?.id === id && entry.commit === head);
    if (!onHead.every((entry) => isText(entry.check) && entry.result === 'passed')) return true;
    if (/\breviewer\b/i.test(owner) && !passed.includes(id)) return true;
    return !/^\s*reviewer\s*$/i.test(owner) && onHead.length === 0;
  });
  const unknown = spec.requirements.some((id) => !isText(ownerOf(spec, id)));
  return [
    unknown && 'spec-owners-unknown',
    ids.length > 0 && `uncovered: ${ids.map(show).join(', ')}`,
  ].filter(Boolean);
}

const RETURN_TO_SPEC = 'return to spec review';

function intentMoved(spec, risk) {
  const matched = (rule) => risk?.class === 'needs-owner' && risk.reasons.some((r) => r.rule === rule);
  const changed = spec?.changed === true;
  // An implementation may not edit a spec. The pull request that writes one has none pinned.
  const edited = specState(spec) === 'given' && matched('intent');
  return changed || edited || matched('weakened-test')
    ? [RETURN_TO_SPEC, changed && 'spec-changed']
    : [];
}

const RISK_CLASSES = ['needs-owner', 'unclassified', 'eligible'];

/**
 * @param evidence what `decide` read, plus optional `findings`: the requirement id, or other
 *   subject, of each confirmed review finding that is still open, and `reviewerPassed`: the ids
 *   the review report passed (`reviewerPasses`).
 * @param {{next: string, reason: string}} decision from `decide`.
 * @param {{class: string, reasons: {rule: string, path: string|null}[]}} risk from `classify`.
 * @param {{required?: boolean, pin?: string, requirements?: string[], changed?: boolean,
 *   coverage?: {id: string, check: string, result: string, commit: string}[],
 *   owners?: Record<string, string>}} [spec]
 *   `required: false` says the ticket needs no spec. Leaving `spec` out says nothing, and holds.
 * @returns {{next: string, policy: 'recommend'|'hold'|'needs-human'|'fix'|'none', reasons: string[]}}
 *   `policy` is the policy's own verdict, also where `next` keeps the earlier decision.
 */
export function applyPolicy(evidence, decision, risk, spec) {
  if (!STRICTNESS.includes(decision.next)) throw new TypeError(`unknown decision: ${decision.next}`);
  if (decision.next === 'closed') return { next: 'closed', policy: 'none', reasons: [decision.reason] };

  const { fixes, head } = evidence;
  const exhausted = fixes.used >= fixes.cap;
  const ownerDecides = decision.reason === OWNER_DECISION;
  // The open threads of an owner decision are its risks, not defects.
  const found = defects(evidence).filter((defect) => defect && !(ownerDecides && defect === 'unresolved-threads'));
  const paths = (cls, format) => (risk?.class === cls ? risk.reasons.map(format) : []);

  // The first row with a reason gives the verdict, so the order is part of the behaviour.
  // The reasons of every row are reported.
  const rows = [
    ['hold', [
      ...missingSpec(spec),
      ...missingEvidence(evidence),
      !RISK_CLASSES.includes(risk?.class) && 'risk-unknown',
    ]],
    // The same budget as the decision table, for a finding that has no review thread.
    [exhausted ? 'needs-human' : 'fix', [found.length > 0 && exhausted && 'fix-cap-reached', ...found]],
    ['hold', uncovered(spec, head, evidence.reviewerPassed)],
    ['needs-human', ownerDecides ? [`${OWNER_DECISION}: ${evidence.ownerRisks.map(({ id }) => id).join(', ')}`] : []],
    ['needs-human', intentMoved(spec, risk)],
    ['needs-human', paths('needs-owner', ({ rule, path }) => `${rule}: ${show(path)}`)],
    ['hold', paths('unclassified', ({ rule, path }) => `risk-unclassified: ${show(path ?? rule)}`)],
  ].map(([verdict, reasons]) => [verdict, reasons.filter(Boolean)]);

  const policy = rows.find(([, reasons]) => reasons.length > 0)?.[0] ?? 'recommend';
  const reasons = rows.flatMap(([, list]) => list);
  // An owner decision always has its own row above, so its verdict is never `recommend`.
  if (ownerDecides) return { next: policy, policy, reasons };
  const next = decision.next === 'merge-ready' && policy !== 'recommend' ? policy : decision.next;
  // A decision that stands keeps its reason, first.
  return { next, policy, reasons: [...new Set(next === decision.next ? [decision.reason, ...reasons] : reasons)] };
}
