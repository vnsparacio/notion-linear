// The only file that knows the Notion SDK's value shapes.
import type { NotionRichTextItem } from "@notionhq/custom-blocks"
import type {
  NotionPageData,
  NotionPagePropertyWrites,
} from "@notionhq/custom-blocks/pages"
import type { GateWrite, Ticket } from "./model"
import { UNKNOWN } from "./projects"

/** Columns the block cannot work without, with the label shown when unbound. */
export const REQUIRED: Record<string, string> = {
  title: "Title",
  status: "Status",
  authorized: "Authorized",
  runner: "Runner",
  route: "Route",
}

/** The same for the Projects database, which the block works without. */
export const PROJECTS_REQUIRED: Record<string, string> = { name: "Name" }

function text(items: NotionRichTextItem[] | null | undefined) {
  return (items ?? []).map((item) => item.plainText ?? "").join("")
}

/** Returns null for a row whose title or status the viewer cannot read. */
export function readTicket(
  id: string,
  data: Pick<NotionPageData, "getPropertyByKey" | "lastEditedTime">
): Ticket | null {
  const get = (key: string) => {
    const value = data.getPropertyByKey(key)
    return value && !("restricted" in value && value.restricted) ? value : null
  }
  const title = get("title")
  const status = get("status")
  if (title?.type !== "title" || status?.type !== "status") return null

  const select = (key: string) => {
    const v = get(key)
    return v?.type === "select" ? (v.select?.name ?? "") : ""
  }
  const checkbox = (key: string) => {
    const v = get(key)
    return v?.type === "checkbox" ? v.checkbox === true : false
  }
  const ticketId = get("ticketId")
  const blockedBy = get("blockedBy")
  const agentStatus = get("agentStatus")
  const attempts = get("attempts")
  const project = data.getPropertyByKey("project")
  const projectHidden = Boolean(project && "restricted" in project && project.restricted)
  const note = data.getPropertyByKey("ownerNote")
  const noteHidden = note !== null && note !== undefined && "restricted" in note && note.restricted
  const pr = get("pr")
  const relation = blockedBy?.type === "relation" ? blockedBy.relation : []
  const truncated = blockedBy?.type === "relation" && blockedBy.hasMore === true

  return {
    id,
    key: ticketId?.type === "unique_id" ? ticketId.uniqueId : "",
    title: text(title.title),
    status: status.status?.name ?? "",
    authorized: checkbox("authorized"),
    runner: select("runner"),
    route: select("route"),
    recommendedRoute: select("recommendedRoute"),
    blockedBy: relation.map((r) => r.id),
    blockedByTruncated: truncated,
    agentStatus: agentStatus?.type === "rich_text" ? text(agentStatus.richText) : "",
    agentBlocked: checkbox("agentBlocked"),
    attempts: attempts?.type === "number" ? attempts.number : null,
    priority: select("priority"),
    risk: select("risk"),
    source: select("source"),
    pr: pr?.type === "url" ? (pr.url ?? "") : "",
    workstream: select("workstream"),
    project: projectHidden
      ? UNKNOWN
      : project?.type === "relation"
        ? (project.relation?.[0]?.id ?? "")
        : "",
    ownerNote: noteHidden ? null : note?.type === "rich_text" ? text(note.richText) : "",
    updated: data.lastEditedTime,
  }
}

/** A project's name, or null when the viewer may not read it. */
export function readProjectName(data: Pick<NotionPageData, "getPropertyByKey">) {
  const name = data.getPropertyByKey("name")
  if (name?.type !== "title" || ("restricted" in name && name.restricted)) return null
  return text(name.title)
}

export function gateProperties(write: GateWrite): NotionPagePropertyWrites {
  return {
    authorized: { type: "checkbox", checkbox: write.authorized },
    runner: { type: "select", select: { name: write.runner } },
    route: { type: "select", select: { name: write.route } },
    status: { type: "status", status: { name: write.status } },
  }
}

export function statusProperty(name: string): NotionPagePropertyWrites {
  return { status: { type: "status", status: { name } } }
}

function noteProperty(note: string): NotionPagePropertyWrites[string] {
  return { type: "rich_text", richText: note ? [{ plainText: note }] : [] }
}

/** The owner's answer and the release, always in one update (specs/ENG-16). */
export function answerProperties(note: string): NotionPagePropertyWrites {
  return { ownerNote: noteProperty(note), agentBlocked: { type: "checkbox", checkbox: false } }
}

/** The owner's note and the move to Rework, always in one update. */
export function reworkProperties(note: string): NotionPagePropertyWrites {
  return { ownerNote: noteProperty(note), ...statusProperty("Rework") }
}
