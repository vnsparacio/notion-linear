// Pure rules for the project picker (specs/ENG-18, F24 to F35). No Notion or
// React imports, so they can be tested with plain node.
import { needsYou, queueLength, type Ticket } from "./model"

/** What can be chosen besides a project's page id. */
export const ALL = "all"
export const NONE = "none"
/** Also `Ticket.project` where the viewer may not read the relation. */
export const UNKNOWN = "unknown"

/** The name of each project the viewer can read, by page id. */
export type Names = ReadonlyMap<string, string>

export type Picker = {
  notice: string // what the owner has to connect or map, or ""
  entries: { value: string; label: string }[] // none: no picker is shown
  choice: string
}

/** The entry a ticket is under. */
function entryOf(t: Ticket, names: Names) {
  if (!t.project) return NONE
  return names.has(t.project) ? t.project : UNKNOWN
}

/**
 * The picker, from how far the project rows have loaded. The remembered choice
 * holds only while it is offered. It is not given up when it is not: the
 * tickets or the project rows may still be on their way.
 */
export function picker({
  phase,
  projectMapped,
  tickets,
  names,
  remembered,
}: {
  phase: "loading" | "error" | "unavailable" | "not_bound" | "unmapped" | "ready"
  projectMapped: boolean
  tickets: Ticket[]
  names: Names
  remembered: string | null
}): Picker {
  const without = (notice: string): Picker => ({ notice, entries: [], choice: ALL })
  if (phase === "loading") return without("")
  if (phase !== "ready") return without("Connect Projects in Data access to choose a project.")
  if (!projectMapped) return without("Map Project in Data access to choose a project.")

  const used = new Set(tickets.map((t) => entryOf(t, names)))
  const entries = [
    { value: ALL, label: "All projects" },
    ...[...names]
      .filter(([id]) => used.has(id))
      .map(([value, name]) => ({ value, label: name || "Untitled" }))
      .sort((a, b) => a.label.localeCompare(b.label)),
    ...(used.has(UNKNOWN) ? [{ value: UNKNOWN, label: "Unknown project" }] : []),
    ...(used.has(NONE) ? [{ value: NONE, label: "No project" }] : []),
  ]
  const offered = remembered !== null && entries.some((e) => e.value === remembered)
  return { notice: "", entries, choice: offered ? remembered : ALL }
}

/**
 * The tickets under one entry. Join blockers before this, with every loaded
 * ticket: one that is left out would count as unknown, and so as open.
 */
export function narrow(tickets: Ticket[], choice: string, names: Names) {
  return choice === ALL ? tickets : tickets.filter((t) => entryOf(t, names) === choice)
}

/**
 * The line under Needs you (specs/ENG-15, F52): how many of its rows the picker
 * hides, or "" for none.
 */
export function outsideNotice(all: Ticket[], shown: Ticket[]) {
  const n = queueLength(needsYou(all)) - queueLength(needsYou(shown))
  if (n <= 0) return ""
  return `${n} more ${n === 1 ? "needs" : "need"} you outside this project.`
}

const KEY = "control-room.project"
/** `localStorage`, behind a function: in some frames reading it throws. */
type Storage = () => Pick<globalThis.Storage, "getItem" | "setItem"> | null | undefined

/** The choice this browser kept, or null. */
export function recall(storage: Storage) {
  try {
    return storage()?.getItem(KEY) ?? null
  } catch {
    return null
  }
}

/** Keeps the choice in this browser. False when the browser refuses. */
export function remember(storage: Storage, choice: string) {
  try {
    const store = storage()
    store?.setItem(KEY, choice)
    return Boolean(store)
  } catch {
    return false
  }
}
