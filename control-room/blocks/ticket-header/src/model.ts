// Pure rules for the ticket header. No Notion SDK or React code, so they can
// be tested with plain node. The statuses are those in docs/schema.md.
import type { DataSourceState } from "@notionhq/custom-blocks/data-sources"
import type { NotionPagePropertyValue } from "@notionhq/custom-blocks/pages"
import { activityOf, type Activity } from "./activity"
import { facts, type Facts, type Ticket } from "./facts"

/** The columns the header reads: the keys in control-room/src/index.ts. */
export const COLUMNS = {
  status: "Status",
  pr: "PR",
  prStatus: "PR status",
  checks: "Checks",
  spec: "Spec",
  specRevision: "Spec revision",
  risk: "Risk",
  runner: "Runner",
  route: "Route",
  writer: "Writer",
  agentStatus: "Agent status",
  attempts: "Attempts",
  branch: "Branch",
  updated: "Updated",
} satisfies Record<keyof Ticket, string>
const KEYS = Object.keys(COLUMNS) as (keyof Ticket)[]

/** Optional: without it, only the Activity part is missing. */
export const ACTIVITY = "Activity"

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
  | {
      phase: "ready"
      steps: Step[]
      unmapped: string[]
      facts: Facts | null
      activity: Activity
      now: number
    }

/** A value as text. Null when the viewer may not read it. */
function text(value: NotionPagePropertyValue | null): string | null {
  if (!value) return ""
  if ("restricted" in value && value.restricted) return null
  switch (value.type) {
    case "rich_text":
      return (value.richText ?? []).map((item) => item.plainText ?? "").join("").trim()
    case "select":
      return value.select?.name ?? ""
    case "status":
      return value.status?.name ?? ""
    case "url":
      return value.url ?? ""
    case "number":
      return String(value.number ?? "")
    case "last_edited_time":
      return value.lastEditedTime ?? ""
    default:
      return null
  }
}

export function headerView(
  binding: Binding,
  page: PageRead,
  now = Date.now()
): View {
  if (page.type === "unreadable")
    return { phase: "unreadable", detail: page.detail }
  if (binding.status === "error")
    return { phase: "error", message: binding.error.message }
  if (binding.type === "loading") return { phase: "loading" }
  if (binding.type === "unavailable") return { phase: "unreadable" }
  if (binding.type === "not_bound")
    return { phase: "not_bound", columns: Object.values(COLUMNS) }
  // A containing page comes with no key mapping of its own, so each column's ID
  // is taken from the database binding and the value is read by that ID.
  const ids = new Map(
    KEYS.map((key) => [key, binding.getPropertyByKey(key)?.id])
  )
  const unmapped = KEYS.filter((key) => !ids.get(key)).map((k) => COLUMNS[k])
  if (!ids.get("status")) return { phase: "unmapped", columns: unmapped }
  if (page.type === "loading") return { phase: "loading" }

  const read = (key: keyof Ticket) => {
    const id = ids.get(key)
    return id ? text(page.getPropertyById(id)) : ""
  }
  const values = KEYS.map((key) => [key, read(key)] as const)
  const status = read("status")
  // A value that may not be read must not pass for an empty one.
  if (!status || values.some(([, value]) => value === null))
    return { phase: "unreadable" }
  const steps = lifecycle(status)
  if (!steps) return { phase: "unknown_status", status }
  const row = Object.fromEntries(values) as Record<keyof Ticket, string>
  const ticket = { ...row, attempts: Number(row.attempts) }
  const activityId = binding.getPropertyByKey("activity")?.id
  const activity: Activity = activityId
    ? activityOf(page.getPropertyById(activityId))
    : { state: "unconnected" }
  return {
    phase: "ready",
    steps,
    unmapped,
    facts: unmapped.length ? null : facts(ticket, now),
    activity,
    now,
  }
}
