// What the header says about a ticket: the verdict, the evidence and the run
// panel. Pure rules from specs/ENG-17, tested with plain node. The forms of
// `Checks` and `PR status` are defined in docs/schema.md.
import { ago, CLOSED } from "../../control-room/src/model"

/** The ticket's columns as plain text. An empty one is "". */
export type Ticket = {
  status: string
  pr: string
  prStatus: string
  checks: string
  spec: string
  specRevision: string
  risk: string
  runner: string
  route: string
  writer: string
  agentStatus: string
  attempts: number
  branch: string
  updated: string
}

export type Row = {
  name: string
  text: string
  /** The part of `text` that is a link, always at its start. */
  link?: { text: string; url: string }
  passed?: boolean
}

export type Facts = {
  verdict: string | null
  /** What the verdict's sentence ends with, or "". */
  reasons: string
  /** A `PR status` that cannot be used, as it is stored. */
  unread: string | null
  dimmed: boolean
  evidence: Row[]
  run: Row[]
}

const FIX_ROUNDS = 2
const NONE = "None yet"

const CI = {
  passed: "Passed",
  failed: "Failed",
  pending: "Pending",
  missing: "Missing",
  unknown: "Unknown",
}
const REVIEW = {
  passed: "Passed",
  running: "Running",
  missing: "Missing",
  errored: "Errored",
}
const NEXT = {
  closed: "",
  "merge-ready": "CI and the review passed. Ready for your merge decision.",
  hold: "On hold:",
  "needs-human": "Stuck. It needs you:",
  fix: "Needs a fix:",
  wait: "Waiting:",
  verify: "Needs another check:",
}

type PrStatus = {
  head: string
  checked: string
  ci: keyof typeof CI
  review: keyof typeof REVIEW
  threads: number
  risk: string
  next: keyof typeof NEXT
  reason: string
}

const PR_STATUS =
  /^PR #(?<pr>\d+) head=(?<head>[0-9a-f]{7,40}|unknown) checked=(?<checked>\S+) ci=(?<ci>\S+) review=(?<review>\S+) threads=(?<threads>\d+) fixes=\d+\/\d+ risk=(?<risk>\S+) policy=\S+ next=(?<next>\S+) reason=(?<reason>.+)$/s

/** Null when the text is not the form, or is about another pull request. */
function parsePrStatus(text: string, pr: string | null): PrStatus | null {
  const f = PR_STATUS.exec(text)?.groups
  if (!f || f.pr !== pr) return null
  const known =
    Object.hasOwn(CI, f.ci) &&
    Object.hasOwn(REVIEW, f.review) &&
    Object.hasOwn(NEXT, f.next) &&
    (f.next !== "closed" || ["merged", "closed"].includes(f.reason))
  return known ? ({ ...f, threads: Number(f.threads) } as unknown as PrStatus) : null
}

/** The block may only open GitHub, so nothing else becomes a link. */
function github(url: string) {
  return url.startsWith("https://github.com/") ? url : null
}

function verdict(t: Ticket, status: PrStatus | null): [string, string?] {
  if (CLOSED.includes(t.status))
    return ["Closed. The facts below are the last ones read before that."]
  if (!t.pr) return ["No pull request yet."]
  if (!status)
    return ["Not read yet. The dispatcher fills this in on its next run."]
  if (t.writer)
    return ["An agent is working on this. The facts below are from before its run."]
  if (mayBeRunning(t))
    return ["An agent may be working on this. The facts below may be from before its run."]
  const { next, reason, head } = status
  if (next === "closed")
    return [reason === "merged" ? "Merged." : "Closed without a merge."]
  if (next === "merge-ready") return [NEXT[next]]
  const finished =
    (next === "hold" || next === "needs-human") &&
    t.status === "In Review" &&
    t.agentStatus.includes(`In Review at ${head}`)
  return [
    finished ? "Finished. Before merging, inspect or decide:" : NEXT[next],
    reason,
  ]
}

/** `Writer` shows every run of a Claude ticket only (NL-49). */
function mayBeRunning(t: Ticket) {
  return (
    t.runner !== "Claude" &&
    (t.status === "Rework" || t.status === "In Progress")
  )
}

export function age(iso: string, now: number) {
  const text = ago(iso, now)
  return text === "now" ? "just now" : text && `${text} ago`
}

function specRow(t: Ticket): Row {
  const pin = /^([0-9a-f]{7,40}): *(.+)$/s.exec(t.specRevision)
  const text = pin
    ? `${pin[2]} at ${pin[1].slice(0, 7)}`
    : t.specRevision || (t.spec ? "No revision pinned" : "No spec pinned")
  const url = github(t.spec)
  return { name: "Spec", text, link: url ? { text, url } : undefined }
}

function pullRequestRow(
  t: Ticket,
  number: string | null,
  status: PrStatus | null,
  now: number
): Row {
  const label = number ? `#${number}` : t.pr
  const url = github(t.pr)
  const read = status && age(status.checked, now)
  return {
    name: "Pull request",
    text:
      label +
      (status ? ` at ${status.head}` : "") +
      (read ? `, read ${read}` : ""),
    link: url ? { text: label, url } : undefined,
  }
}

function checksRow(t: Ticket, status: PrStatus | null): Row {
  const name = "Checks"
  const tally = /^(\d+)\/(\d+) at ([0-9a-f]{7,40})(;.*)?$/s.exec(t.checks)
  if (!tally) return { name, text: t.checks || NONE }
  const [, passed, total, commit, rest = ""] = tally
  const head = status && status.head !== "unknown" ? status.head : null
  if (head && !commit.startsWith(head) && !head.startsWith(commit))
    return {
      name,
      text: `${passed}/${total}, for an older commit, ${commit}${rest}`,
    }
  return {
    name,
    text: t.checks,
    passed: head !== null && passed === total && Number(total) > 0 && !rest,
  }
}

function evidence(
  t: Ticket,
  number: string | null,
  status: PrStatus | null,
  now: number
): Row[] {
  if (!t.pr) return [specRow(t)]
  // Without a reading: none was made, or the one there cannot be used.
  const none = t.prStatus ? "Unknown" : NONE
  const threads = status?.threads
    ? `${status.threads} open thread${status.threads === 1 ? "" : "s"}`
    : "no open threads"
  return [
    pullRequestRow(t, number, status, now),
    specRow(t),
    checksRow(t, status),
    {
      name: "CI",
      text: status ? CI[status.ci] : none,
      passed: status?.ci === "passed",
    },
    {
      name: "Review",
      text: status ? `${REVIEW[status.review]}, ${threads}` : none,
      passed: status?.review === "passed" && status.threads === 0,
    },
    {
      name: "Risk",
      text: `Estimate: ${t.risk || "none yet"}. Changed files: ${status?.risk ?? none.toLowerCase()}`,
    },
  ]
}

function runPanel(t: Ticket, now: number): Row[] {
  const rounds = Math.max(0, t.attempts - 1)
  return [
    {
      name: "Runner",
      text: `${t.runner || "No runner"}, ${t.route || "no route"}`,
    },
    { name: "Held by", text: t.writer || "No agent holds this ticket" },
    { name: "Agent", text: t.agentStatus || NONE },
    { name: "Fix rounds", text: `${rounds} of ${FIX_ROUNDS}` },
    { name: "Branch", text: t.branch || NONE },
    { name: "Last edit", text: age(t.updated, now) || "Unknown" },
  ]
}

export function facts(t: Ticket, now: number): Facts {
  const number = /\/pull\/(\d+)/.exec(t.pr)?.[1] ?? null
  const status = parsePrStatus(t.prStatus, number)
  const unread = t.pr && t.prStatus && !status ? t.prStatus : null
  const running = t.writer !== "" || mayBeRunning(t)
  const rows = evidence(t, number, status, now)
  const [sentence, reasons = ""] = verdict(t, status)
  return {
    verdict: unread ? null : sentence,
    reasons,
    unread,
    dimmed: running && t.pr !== "",
    evidence: running ? rows.map((row) => ({ ...row, passed: false })) : rows,
    run: runPanel(t, now),
  }
}
