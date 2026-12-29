// Pure rules for the Tickets tab (specs/ENG-18, F1 to F5). No Notion or React
// imports, so they can be tested with plain node.
import { byPriority, isClosed, PRIORITY_ORDER, RUNNERS, type Ticket } from "./model"

/** Closest to done first (D3). Any other status follows these. */
export const GROUP_ORDER = [
  "Merging",
  "In Review",
  "Rework",
  "In Progress",
  "Ready for Agent",
  "Backlog",
  "Triage",
  "Watch",
  "Done",
  "Canceled",
  "Duplicate",
]

/** For each value filter, null is Any and "" is None: tickets without a value. */
export type Filters = {
  show: "open" | "all"
  workstream: string | null
  priority: string | null
  runner: string | null
}

export const DEFAULT_FILTERS: Filters = {
  show: "open",
  workstream: null,
  priority: null,
  runner: null,
}

const FIELDS = ["workstream", "priority", "runner"] as const

/** A ticket is listed only if it matches every filter. */
export function filterTickets(tickets: Ticket[], filters: Filters) {
  return tickets.filter(
    (t) =>
      (filters.show === "all" || !isClosed(t)) &&
      FIELDS.every((field) => filters[field] === null || t[field] === filters[field])
  )
}

/**
 * The tickets the tab lists. With Workstream unmapped there is no control to
 * undo that filter, so it does not apply.
 */
export function listedTickets(tickets: Ticket[], filters: Filters, workstreamMapped: boolean) {
  return filterTickets(tickets, workstreamMapped ? filters : { ...filters, workstream: null })
}

/** The named values each filter offers, besides Any and None. */
export function filterOptions(tickets: Ticket[], filters: Filters) {
  const offer = (field: (typeof FIELDS)[number], known: readonly string[]) => {
    const others = new Set<string>()
    // The chosen value stays offered after its last ticket has changed.
    for (const value of [...tickets.map((t) => t[field]), filters[field]])
      if (value && !known.includes(value)) others.add(value)
    return [...known, ...[...others].sort()]
  }
  return {
    workstream: offer("workstream", []),
    priority: offer("priority", PRIORITY_ORDER),
    runner: offer("runner", RUNNERS),
  }
}

function lastEditedFirst(a: Ticket, b: Ticket) {
  return (b.updated ?? "").localeCompare(a.updated ?? "")
}

/** One group per status that has a ticket, each in its own order. */
export function groupByStatus(tickets: Ticket[]) {
  const groups = new Map<string, Ticket[]>()
  for (const t of tickets) {
    const group = groups.get(t.status)
    if (group) group.push(t)
    else groups.set(t.status, [t])
  }
  const rank = (status: string) => {
    const i = GROUP_ORDER.indexOf(status)
    return i < 0 ? GROUP_ORDER.length : i
  }
  return [...groups]
    .sort(([a], [b]) => rank(a) - rank(b) || a.localeCompare(b))
    .map(([status, rows]) => ({
      status,
      // Every ticket in a group shares a status, so the first one speaks for all.
      tickets: rows.sort(isClosed(rows[0]) ? lastEditedFirst : byPriority),
    }))
}
