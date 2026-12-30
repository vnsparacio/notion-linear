// Pure rules for the project picker (specs/ENG-18, F24 to F35 and F54 to F63). No Notion or
// React imports, so they can be tested with plain node.
import { needsYou, queueLength, type Ticket } from "./model"

/** The entry that stands for no choice. It is never in a choice itself. */
export const ALL = "all"
/** What can be chosen besides a project's page id. */
export const NONE = "none"
/** Also `Ticket.project` where the viewer may not read the relation. */
export const UNKNOWN = "unknown"

/** The name of each project the viewer can read, by page id. */
export type Names = ReadonlyMap<string, string>

export type Picker = {
  notice: string // what the owner has to connect or map, or ""
  entries: { value: string; label: string }[] // none: no picker is shown
  choice: string[] // the entries ticked, in the order shown; none: every ticket
}

/** The entry a ticket is under. */
function entryOf(t: Ticket, names: Names) {
  if (!t.project) return NONE
  return names.has(t.project) ? t.project : UNKNOWN
}

/**
 * The picker, from how far the project rows have loaded. A remembered entry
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
  remembered: string[]
}): Picker {
  const without = (notice: string): Picker => ({ notice, entries: [], choice: [] })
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
  const choice = entries.map((e) => e.value).filter((v) => v !== ALL && remembered.includes(v))
  return { notice: "", entries, choice }
}

/** With more entries than this besides All projects, the list has a filter box. */
export const FILTER_ABOVE = 8

/** The labels of the ticked entries, in the order shown. */
export function chosenLabels({ entries, choice }: Pick<Picker, "entries" | "choice">) {
  return entries.filter((e) => choice.includes(e.value)).map((e) => e.label)
}

/** What the picker's button says. */
export function buttonText(labels: string[]) {
  if (labels.length === 0) return "All projects"
  return labels.length === 1 ? labels[0] : `${labels.length} projects`
}

/** The entries whose label contains the text, below All projects. */
export function matching(entries: Picker["entries"], text: string) {
  const wanted = text.trim().toLowerCase()
  return entries.filter((e) => e.value === ALL || e.label.toLowerCase().includes(wanted))
}

/** The choice after one entry is ticked or unticked. All projects clears it. */
export function toggle(choice: string[], value: string) {
  if (value === ALL) return []
  return choice.includes(value) ? choice.filter((v) => v !== value) : [...choice, value]
}

/**
 * The tickets under the chosen entries, or all with none. Join blockers before this, with every loaded
 * ticket: one that is left out would count as unknown, and so as open.
 */
export function narrow(tickets: Ticket[], choice: string[], names: Names) {
  return choice.length === 0 ? tickets : tickets.filter((t) => choice.includes(entryOf(t, names)))
}

/**
 * The line under Needs you (specs/ENG-15, F52): how many of its rows the picker
 * hides, or "" for none. `chosen` is how many entries are ticked.
 */
export function outsideNotice(all: Ticket[], shown: Ticket[], chosen: number) {
  const n = queueLength(needsYou(all)) - queueLength(needsYou(shown))
  if (n <= 0) return ""
  return `${n} more ${n === 1 ? "needs" : "need"} you outside ${chosen > 1 ? "these projects" : "this project"}.`
}

const KEY = "control-room.project"
/** `localStorage`, behind a function: in some frames reading it throws. */
type Storage = () => Pick<globalThis.Storage, "getItem" | "setItem"> | null | undefined

/** The choice this browser kept, or none. */
export function recall(storage: Storage): string[] {
  let kept: string | null | undefined
  try {
    kept = storage()?.getItem(KEY)
    const list: unknown = JSON.parse(kept ?? "[]")
    if (Array.isArray(list)) return list.filter((v) => typeof v === "string")
  } catch {
    // Storage is blocked, or the value is not JSON.
  }
  // The picker for one project kept its id bare, or "all".
  return kept && kept !== ALL ? [kept] : []
}

/** Keeps the choice in this browser. False when the browser refuses. */
export function remember(storage: Storage, choice: string[]) {
  try {
    const store = storage()
    store?.setItem(KEY, JSON.stringify(choice))
    return Boolean(store)
  } catch {
    return false
  }
}
