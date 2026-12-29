// Pure rules for authorizing several tickets at once (specs/ENG-18, F8 to F11).
// No Notion or React imports, so they can be tested with plain node.
import { allowedPair, gateWrite, routesFor, RUNNERS, type GateWrite, type Ticket } from "./model"

export type Pair = { runner: string; route: string }

export const PAIRS: Pair[] = RUNNERS.flatMap((runner) =>
  routesFor(runner).map((route) => ({ runner, route }))
)

/** Only a Backlog ticket that waits for the owner's decision can be selected. */
export function selectable(t: Ticket) {
  return t.status === "Backlog" && !t.authorized && !t.agentBlocked
}

/**
 * The selection without the tickets that are no longer listed or eligible.
 * Returns the same set when nothing was dropped.
 */
export function keepSelected(selected: ReadonlySet<string>, listed: Ticket[]) {
  const can = new Set(listed.filter(selectable).map((t) => t.id))
  const kept = [...selected].filter((id) => can.has(id))
  return kept.length === selected.size ? selected : new Set(kept)
}

/** Two or more ticked rows are authorized together (specs/ENG-15, F47, F49). */
export const BULK_MIN = 2

/**
 * The pair the Now view's panel opens on (specs/ENG-15, F48): every ticket has
 * the same recommendation, none has another Route, and it pairs with the Runner
 * they all have, or with Claude when none has one. Otherwise nothing.
 */
export function recommendedPair(tickets: Ticket[]): Pair | null {
  const [first] = tickets
  if (!first) return null
  const route = first.recommendedRoute
  const runner = first.runner || "Claude"
  const shared = tickets.every(
    (t) =>
      t.recommendedRoute === route &&
      t.runner === first.runner &&
      (t.route === "" || t.route === route)
  )
  return shared && allowedPair(runner, route) ? { runner, route } : null
}

export type Store = {
  /** Asked before each write. "stale" means nothing on screen can be trusted. */
  check(id: string): Promise<"eligible" | "ineligible" | "stale">
  /** One update of the ticket. Returns the error, or "" once it is written. */
  write(id: string, write: GateWrite): Promise<string>
}

export type BulkReport = {
  written: Ticket[]
  skipped: Ticket[]
  failed: { ticket: Ticket; message: string } | null
  /** Left alone because the run ended early. */
  notStarted: Ticket[]
  /** The rows stopped being current. */
  stopped: boolean
}

export type BulkState = {
  /** The tickets of the run under way, or null. */
  writing: Ticket[] | null
  report: BulkReport | null
}

/** Held while a run or an owner's note writes. Those that share one take turns. */
export class BulkLock {
  held = false
  private listeners = new Set<() => void>()

  subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  snapshot = () => this.held

  set(held: boolean) {
    this.held = held
    for (const listener of this.listeners) listener()
  }
}

/** Both views stay mounted over the same tickets, so everything here shares this. */
export const oneRun = new BulkLock()

/**
 * Held while Now writes one ticket: the gate or a triage move. It stops no
 * other write. The project picker waits for it, as it does for `oneRun`.
 */
export const oneWrite = new BulkLock()

/** One bulk authorize at a time, with the state the screen shows. */
export class BulkRun {
  state: BulkState = { writing: null, report: null }
  private listeners = new Set<() => void>()

  constructor(readonly lock = new BulkLock()) {}

  subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  snapshot = () => this.state

  private set(state: BulkState) {
    this.state = state
    for (const listener of this.listeners) listener()
  }

  dismiss() {
    if (!this.state.writing) this.set({ writing: null, report: null })
  }

  /**
   * Writes the gate for each ticket in turn and stops at the first failure.
   * Nothing is undone. Returns null, having written nothing, if a run is under
   * way, this one or another that shares its lock. Throws, having written nothing, for a pair the gate does not allow.
   */
  async start(tickets: Ticket[], pair: Pair, store: Store): Promise<BulkReport | null> {
    if (this.state.writing || this.lock.held) return null
    const write = gateWrite(pair.runner, pair.route)
    // Taken before the first await, so no other run can start in between.
    this.lock.set(true)
    this.set({ writing: tickets, report: null })
    const report: BulkReport = {
      written: [],
      skipped: [],
      failed: null,
      notStarted: [],
      stopped: false,
    }
    for (const [i, ticket] of tickets.entries()) {
      try {
        const check = await store.check(ticket.id)
        if (check === "stale") {
          report.stopped = true
          report.notStarted = tickets.slice(i)
          break
        }
        if (check === "ineligible") {
          report.skipped.push(ticket)
          continue
        }
        const message = await store.write(ticket.id, write)
        if (message) report.failed = { ticket, message }
        else report.written.push(ticket)
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error)
        report.failed = { ticket, message }
      }
      if (report.failed) {
        report.notStarted = tickets.slice(i + 1)
        break
      }
    }
    this.lock.set(false)
    this.set({ writing: null, report })
    return report
  }
}
