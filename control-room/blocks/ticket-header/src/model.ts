// Pure rules for the ticket header. No Notion SDK or React code, so they can
// be tested with plain node. The statuses are those in docs/schema.md.
import type { DataSourceState } from "@notionhq/custom-blocks/data-sources"
import type { NotionPagePropertyValue } from "@notionhq/custom-blocks/pages"

const STRIP = [
  "Backlog",
  "Ready for Agent",
  "In Progress",
  "In Review",
  "Done",
]

/** A status outside the five takes the place of one, under its own name. */
const STANDS_IN: Record<string, string> = {
  Triage: "Backlog",
  Watch: "Backlog",
  Rework: "In Progress",
  Merging: "In Review",
  Canceled: "Done",
  Duplicate: "Done",
}

export type Step = { name: string; current: boolean }

/** The five steps with the status highlighted, or null for an unknown one. */
export function lifecycle(status: string): Step[] | null {
  const place = STRIP.includes(status) ? status : STANDS_IN[status]
  if (!place) return null
  return STRIP.map((name) =>
    name === place ? { name: status, current: true } : { name, current: false }
  )
}

export type Binding = DataSourceState

/** What the block knows about the page that contains it. */
export type PageRead =
  | { type: "loading" }
  | { type: "unreadable"; detail?: string }
  | {
      type: "data"
      getPropertyById: (id: string) => NotionPagePropertyValue | null
    }

export type View =
  | { phase: "loading" }
  | { phase: "error"; message: string }
  | { phase: "not_bound"; columns: string[] }
  | { phase: "unmapped"; columns: string[] }
  | { phase: "unreadable"; detail?: string }
  | { phase: "unknown_status"; status: string }
  | { phase: "ready"; steps: Step[] }

export function headerView(binding: Binding, page: PageRead): View {
  if (page.type === "unreadable")
    return { phase: "unreadable", detail: page.detail }
  if (binding.status === "error")
    return { phase: "error", message: binding.error.message }
  if (binding.type === "loading") return { phase: "loading" }
  if (binding.type === "unavailable") return { phase: "unreadable" }
  if (binding.type === "not_bound")
    return { phase: "not_bound", columns: ["Status"] }
  // A containing page comes with no key mapping of its own, so the column's ID
  // is taken from the database binding and the value is read by that ID.
  const column = binding.getPropertyByKey("status")
  if (!column) return { phase: "unmapped", columns: ["Status"] }
  if (page.type === "loading") return { phase: "loading" }
  const value = page.getPropertyById(column.id)
  if (value?.type !== "status" || value.restricted || !value.status?.name)
    return { phase: "unreadable" }
  const status = value.status.name
  const steps = lifecycle(status)
  return steps
    ? { phase: "ready", steps }
    : { phase: "unknown_status", status }
}
