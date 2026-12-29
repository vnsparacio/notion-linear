// Where each open ticket stands on the Waves tab (specs/ENG-18, F12 to F20).
// No Notion or React imports, so the rules can be tested with plain node.
import { byPriority, isClosed, openBlockers, type Blocker, type Ticket } from "./model"

const STARTED = ["In Progress", "Rework", "In Review", "Merging"]
/** Only tickets in these statuses, waiting for nothing, count in the width. */
const COUNTED = ["Backlog", "Ready for Agent"]

export type Mark = "Blocker unknown" | "Blocker loop"

export type Card = {
  ticket: Ticket
  blockers: Blocker[] // the open ones
  marks: Mark[]
  warning: string // "" for none
}

export type Waves = {
  started: Card[]
  now: Card[]
  next: Card[]
  later: Card[]
  width: number
  depth: number
}

function unknownBlocker(t: Ticket, blockers: Blocker[]) {
  return t.blockedByTruncated || blockers.some((b) => !b.ticket)
}

/**
 * The length of the longest chain of open tickets ending at each one, and the
 * tickets that block each other in a loop. A loop, and whatever waits on one,
 * has no length. This is Tarjan's search for strongly connected components,
 * which reaches every blocker before the tickets that wait for it. It keeps
 * its own stack, so a long chain cannot overflow the browser's.
 */
function chains(open: Ticket[], blockersOf: Map<string, Blocker[]>) {
  const length = new Map<string, number | null>()
  const loops = new Set<string>()
  const index = new Map<string, number>()
  const low = new Map<string, number>()
  const stack: Ticket[] = []
  const onStack = new Set<string>()
  const path: { ticket: Ticket; next: number }[] = []

  const enter = (t: Ticket) => {
    index.set(t.id, index.size)
    low.set(t.id, index.get(t.id)!)
    stack.push(t)
    onStack.add(t.id)
    path.push({ ticket: t, next: 0 })
  }
  const lower = (id: string, to: number) => low.set(id, Math.min(low.get(id)!, to))

  for (const root of open) {
    if (!index.has(root.id)) enter(root)
    while (path.length) {
      const frame = path[path.length - 1]
      const t = frame.ticket
      const blockers = blockersOf.get(t.id)!
      if (frame.next < blockers.length) {
        const blocker = blockers[frame.next++].ticket
        if (!blocker) continue
        if (!index.has(blocker.id)) enter(blocker)
        else if (onStack.has(blocker.id)) lower(t.id, index.get(blocker.id)!)
        continue
      }
      path.pop()
      if (path.length) lower(path[path.length - 1].ticket.id, low.get(t.id)!)
      if (low.get(t.id) !== index.get(t.id)) continue

      const group = stack.splice(stack.indexOf(t))
      for (const member of group) onStack.delete(member.id)
      if (group.length > 1 || blockers.some((b) => b.id === t.id)) {
        for (const member of group) {
          loops.add(member.id)
          length.set(member.id, null)
        }
        continue
      }
      // A blocker that could not be read adds one ticket to the chain.
      let longest = unknownBlocker(t, blockers) ? 1 : 0
      let endless = false
      for (const { ticket } of blockers) {
        if (!ticket) continue
        const before = length.get(ticket.id)
        if (before == null) endless = true
        else longest = Math.max(longest, before)
      }
      length.set(t.id, endless ? null : longest + 1)
    }
  }
  return { length, loops }
}

/**
 * Places the shown tickets. Blockers and chains are read from every loaded
 * ticket, so a blocker in another project still holds a ticket back.
 */
export function waves(tickets: Ticket[], shown: Ticket[] = tickets): Waves {
  const listed = new Set(shown.map((t) => t.id))
  const byId = new Map(tickets.map((t) => [t.id, t]))
  const open = tickets.filter((t) => !isClosed(t)).sort(byPriority)
  const blockersOf = new Map(open.map((t) => [t.id, openBlockers(t, byId)]))
  const { length, loops } = chains(open, blockersOf)
  /** No open blocker, and the list of blockers was read in full. */
  const free = (t: Ticket) => !t.blockedByTruncated && blockersOf.get(t.id)!.length === 0

  const result: Waves = { started: [], now: [], next: [], later: [], width: 0, depth: 0 }
  const counted: Card[] = []

  for (const ticket of open) {
    if (!listed.has(ticket.id)) continue
    const blockers = blockersOf.get(ticket.id)!
    const marks: Mark[] = []
    if (loops.has(ticket.id)) marks.push("Blocker loop")
    if (unknownBlocker(ticket, blockers)) marks.push("Blocker unknown")
    const card: Card = { ticket, blockers, marks, warning: "" }
    result.depth = Math.max(result.depth, length.get(ticket.id) ?? 0)

    if (STARTED.includes(ticket.status)) result.started.push(card)
    else if (free(ticket)) {
      result.now.push(card)
      if (COUNTED.includes(ticket.status) && !ticket.agentBlocked) counted.push(card)
    } else if (!ticket.blockedByTruncated && blockers.every((b) => b.ticket && free(b.ticket)))
      result.next.push(card)
    else result.later.push(card)
  }

  result.width = counted.length
  for (const card of counted) {
    // A workstream is a set of files in one project (D17).
    const { workstream, project } = card.ticket
    if (!workstream) continue
    const others = counted.filter(
      (c) => c !== card && c.ticket.workstream === workstream && c.ticket.project === project
    )
    if (others.length)
      card.warning = `Same workstream as ${others.map((c) => c.ticket.key || c.ticket.title || "Untitled").join(", ")}`
  }
  return result
}
