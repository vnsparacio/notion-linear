// Pure rules for the control room. No Notion or React imports, so the gate
// logic can be tested with plain node. The rules mirror docs/schema.md and
// the queue query in docs/playbooks/tracker.md; the block cannot read the
// Dispatchable formula, so it computes the same thing from the properties.

export type Ticket = {
  id: string // Notion page id
  key: string // "ENG-12", or "" when the Ticket ID column is not bound
  title: string
  status: string
  authorized: boolean
  runner: string
  route: string
  recommendedRoute: string // advice for the gate; never part of dispatchable
  blockedBy: string[]
  blockedByTruncated: boolean
  agentStatus: string
  agentBlocked: boolean
  attempts: number | null
  priority: string
  risk: string
  source: string
  pr: string
  workstream: string // "" when the column is not mapped
  /** The project's page id, "" for none or not mapped, or UNKNOWN (projects.ts). */
  project: string
  /** The owner's unread note. Null when the viewer may not read it. */
  ownerNote: string | null
  updated: string | null
}

export const RUNNER_ROUTES: Record<string, readonly string[]> = {
  Claude: ["standard", "deep"],
  Codex: ["standard", "deep"],
  Local: ["pi", "swift"],
}
export const RUNNERS = Object.keys(RUNNER_ROUTES)
export const CLOSED = ["Done", "Canceled", "Duplicate"]
export const TRIAGE_MOVES = ["Backlog", "Watch", "Duplicate", "Canceled"] as const
export const STAGES = [
  "Triage",
  "Watch",
  "Backlog",
  "Ready for Agent",
  "In Progress",
  "Rework",
  "In Review",
  "Merging",
  "Done",
]
export const PRIORITY_ORDER = ["Urgent", "High", "Medium", "Low"]
/** A worker that has written nothing for this long is flagged. */
export const SILENT_AFTER_MINUTES = 45

export function isClosed(t: Ticket) {
  return CLOSED.includes(t.status)
}

export function allowedPair(runner: string, route: string) {
  return RUNNER_ROUTES[runner]?.includes(route) ?? false
}

export function routesFor(runner: string) {
  return RUNNER_ROUTES[runner] ?? []
}

/** The route the gate selects: the first candidate that pairs with the runner, else the first allowed. */
export function gateRoute(runner: string, ...candidates: string[]) {
  return candidates.find((route) => allowedPair(runner, route)) ?? routesFor(runner)[0]
}

export type Blocker = { id: string; ticket: Ticket | null }

/**
 * Blockers that still hold a ticket back. A blocker the block could not load
 * counts as open: the owner should look before a worker starts.
 */
export function openBlockers(t: Ticket, byId: Map<string, Ticket>): Blocker[] {
  const open: Blocker[] = []
  for (const id of t.blockedBy) {
    const ticket = byId.get(id) ?? null
    if (!ticket || !isClosed(ticket)) open.push({ id, ticket })
  }
  return open
}

/** The Dispatchable formula from docs/schema.md. */
export function dispatchable(t: Ticket, byId: Map<string, Ticket>) {
  const blocked =
    t.blockedByTruncated || openBlockers(t, byId).length > 0
  return (
    t.authorized &&
    allowedPair(t.runner, t.route) &&
    ((t.status === "Ready for Agent" && !blocked) ||
      t.status === "In Progress" ||
      t.status === "Rework")
  )
}

function keyNumber(t: Ticket) {
  // Number("") is 0, so a ticket with no key would sort first, not last.
  const digits = t.key.replace(/^\D+/, "")
  const n = digits ? Number(digits) : NaN
  return Number.isFinite(n) ? n : Number.MAX_SAFE_INTEGER
}

export function byPriority(a: Ticket, b: Ticket) {
  const rank = (t: Ticket) => {
    const i = PRIORITY_ORDER.indexOf(t.priority)
    return i < 0 ? PRIORITY_ORDER.length : i
  }
  return rank(a) - rank(b) || keyNumber(a) - keyNumber(b)
}

function oldestFirst(a: Ticket, b: Ticket) {
  return (a.updated ?? "").localeCompare(b.updated ?? "")
}

export type Queue = {
  blocked: Ticket[]
  merge: Ticket[]
  authorize: Ticket[]
  triage: Ticket[]
}

/**
 * A ticked `Agent blocked` is unanswered in any status but Rework. Moving a
 * blocked ticket to Rework is one of the owner's two ways to answer it
 * (tracker.md, Blocked), and the dispatcher then launches a fix round.
 */
export function awaitsAnswer(t: Ticket) {
  return t.agentBlocked && t.status !== "Rework"
}

/** Blocked by the dispatcher over its pull request, so unticking starts no worker. */
function blockedOverPr(t: Ticket) {
  return /^[^:]+: PR ready, blocked:/i.test(t.agentStatus)
}

/** Answer is not offered where no worker would read it (specs/ENG-16, Q5). */
export function canAnswer(t: Ticket) {
  return !isClosed(t) && awaitsAnswer(t) && !blockedOverPr(t) && t.ownerNote !== null
}

/** Send to rework needs a pull request to work on. */
export function canRework(t: Ticket) {
  const listed = awaitsAnswer(t) || (t.status === "In Review" && !t.agentBlocked)
  return !isClosed(t) && listed && t.pr !== "" && t.ownerNote !== null
}

/** Both fix rounds are used: `Attempts` counts the first build too. */
export function outOfRounds(t: Ticket) {
  return (t.attempts ?? 0) >= 3
}

/**
 * Released with a note that no worker has taken yet. A worker replaces the
 * question in `Agent status` when it claims the ticket, before it takes the note.
 */
export function isAnswered(t: Ticket) {
  return (
    t.status === "In Progress" &&
    !t.agentBlocked &&
    Boolean(t.ownerNote) &&
    /^[^:]+: blocked:/i.test(t.agentStatus)
  )
}

/** Everything that is the owner's turn, in the order that unblocks agents. */
export function needsYou(tickets: Ticket[]): Queue {
  const open = tickets.filter((t) => !isClosed(t))
  return {
    blocked: open.filter(awaitsAnswer).sort(oldestFirst),
    merge: open
      .filter((t) => t.status === "In Review" && !t.agentBlocked)
      .sort(oldestFirst),
    authorize: open
      .filter((t) => t.status === "Backlog" && !t.authorized && !t.agentBlocked)
      .sort(byPriority),
    triage: open
      .filter((t) => t.status === "Triage" && !t.agentBlocked)
      .sort(oldestFirst),
  }
}

export function queueLength(q: Queue) {
  return q.blocked.length + q.merge.length + q.authorize.length + q.triage.length
}

/**
 * Tickets in progress. The block does not read `Writer`, so a ticket released
 * at a mid-ticket stop still shows here until its status changes.
 */
export function running(tickets: Ticket[]) {
  return tickets
    .filter(
      (t) =>
        (t.status === "In Progress" || t.status === "Merging") && !t.agentBlocked
    )
    .sort(oldestFirst)
}

/**
 * Tickets waiting for a worker, in dispatch order. One that the gate would
 * refuse is listed too, with the reason from `waitReason`.
 */
export function upNext(tickets: Ticket[]) {
  return tickets
    .filter(
      (t) =>
        (t.status === "Ready for Agent" || t.status === "Rework") &&
        !awaitsAnswer(t)
    )
    .sort((a, b) => {
      // Rework first: the owner already asked for it.
      const rework = Number(b.status === "Rework") - Number(a.status === "Rework")
      return rework || byPriority(a, b)
    })
}

/** Why an authorized ticket has not started, in the owner's words. */
export function waitReason(t: Ticket, byId: Map<string, Ticket>) {
  if (!t.authorized) return "Not authorized"
  if (!allowedPair(t.runner, t.route))
    return `${t.runner || "No runner"} and ${t.route || "no route"} are not an allowed pair`
  if (t.status === "Ready for Agent") {
    if (t.blockedByTruncated) return "Has more blockers than the block can read"
    const open = openBlockers(t, byId)
    if (open.length)
      return `Starts when ${open
        .map((b) => b.ticket?.key || "a ticket this block cannot read")
        .join(", ")} ${open.length === 1 ? "is" : "are"} done`
  }
  return t.status === "Rework" ? "Fix round, waiting for a worker" : "Waiting for a worker"
}

export function minutesSince(iso: string | null, now: number) {
  if (!iso) return null
  const then = Date.parse(iso)
  return Number.isNaN(then) ? null : Math.max(0, Math.floor((now - then) / 60000))
}

/** A running ticket whose worker has gone quiet. "PR ready" is a normal wait. */
export function isSilent(t: Ticket, now: number) {
  const minutes = minutesSince(t.updated, now)
  return (
    minutes !== null &&
    minutes >= SILENT_AFTER_MINUTES &&
    !isAnswered(t) &&
    !/pr ready/i.test(t.agentStatus)
  )
}

export function ago(iso: string | null, now: number) {
  const m = minutesSince(iso, now)
  if (m === null) return ""
  if (m < 1) return "now"
  if (m < 60) return `${m}m`
  if (m < 60 * 24) return `${Math.floor(m / 60)}h`
  return `${Math.floor(m / (60 * 24))}d`
}

export function stageCounts(tickets: Ticket[]) {
  return STAGES.map((stage) => ({
    stage,
    count: tickets.filter((t) => t.status === stage).length,
  }))
}

export type GateWrite = {
  authorized: true
  runner: string
  route: string
  status: "Ready for Agent"
}

/**
 * The owner's gate as one write. Refuses a pair the gate does not allow, so
 * the block can never leave a ticket half authorized.
 */
export function gateWrite(runner: string, route: string): GateWrite {
  if (!allowedPair(runner, route))
    throw new Error(`${runner} and ${route} are not an allowed pair`)
  return { authorized: true, runner, route, status: "Ready for Agent" }
}
