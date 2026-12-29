// The ticket's timeline, from its `Activity` property. The form of a line is
// defined in docs/schema.md, and scripts/activity.mjs composes it. That script
// cannot be imported here: a deploy uploads only control-room/. So this is a
// second reader, held against the script's in test/header-activity.test.ts.
import type { NotionPagePropertyValue } from "@notionhq/custom-blocks/pages"

export const ACTORS = ["owner account", "connector", "claude", "codex", "dispatcher", "GitHub", "unknown"]
export const KINDS = ["gate", "status", "run", "checks", "pr", "comment"]

/** One row. A line that does not fit the form has only its `text`. */
export type Entry = { text: string; time?: string; actor?: string }

export type Activity =
  | { state: "entries"; entries: Entry[] }
  | { state: "empty" | "unconnected" | "unreadable" }

/** Lines are split by newlines, or by `<br />`, each bare or in a code span. */
export function splitLines(value: string): string[] {
  return value
    .split(/<br\s*\/?>|\r?\n/)
    .filter((part) => part.trim())
    .map((part) => (part.match(/^<code>(.*)<\/code>$/) ?? part.match(/^(`+)(.*)\1$/))?.at(-1) ?? part)
}

const FORM = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}Z) \| ([^|]+) \| (\w+) \| (.*\S.*)$/

function entry(line: string): Entry {
  const [, time, actor, kind, text] = FORM.exec(line) ?? []
  if (!time || Number.isNaN(Date.parse(time)) || !ACTORS.includes(actor) || !KINDS.includes(kind))
    return { text: line }
  if (kind === "status") return { time, actor, text: text.replace(" > ", " to ") }
  return { time, actor, text: kind === "checks" ? `checks ${text}` : text }
}

/**
 * Newest first. Of two lines with one time, the one stored later comes first. A
 * line without a time goes by the time of the line stored before it, so it
 * stays next to it; the notice of removed lines, stored first, ends up last.
 */
function newestFirst(entries: Entry[]) {
  let previous = ""
  return entries
    .map((e) => ({ e, at: (previous = e.time ?? previous) }))
    .reverse()
    .sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0))
    .map(({ e }) => e)
}

/** The property as one string, or null when it cannot be read. */
function plain(value: NotionPagePropertyValue | null): string | null {
  if (!value) return ""
  if (("restricted" in value && value.restricted) || value.type !== "rich_text") return null
  const items: unknown = value.richText
  if (!Array.isArray(items)) return null
  // Code formatting is only in the annotations, so the text is all there is.
  const texts = items.map((item) => (item as { plainText?: unknown } | null)?.plainText)
  return texts.every((text) => typeof text === "string") ? texts.join("") : null
}

export function activityOf(value: NotionPagePropertyValue | null): Activity {
  const text = plain(value)
  if (text === null) return { state: "unreadable" }
  const entries = newestFirst(splitLines(text).map(entry))
  return entries.length ? { state: "entries", entries } : { state: "empty" }
}
