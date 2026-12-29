// The owner's note: one form per ticket, and the one way to send it
// (specs/ENG-16). Outside React, so it can be tested with plain node.
import type { NotionPage } from "@notionhq/custom-blocks/pages"
import { oneRun, type BulkLock } from "./bulk"
import { canAnswer, canRework, type Ticket } from "./model"
import { answerProperties, readTicket, reworkProperties } from "./notion"

export type NoteKind = "answer" | "rework"

export type NoteForm = {
  id: string
  kind: NoteKind
  text: string
  /** The ticket as the owner saw it. A different one is not written. */
  seen: Ticket
  /** The owner was told that it changed, so the next send starts from the screen. */
  changed: boolean
  sending: boolean
  error: string
}

/** What is on screen at this moment. */
export type NoteScreen = {
  ticket: Ticket | undefined
  page: Pick<NotionPage, "get" | "updateByKey"> | undefined
  /** Nothing may be written: an earlier load, another tab or another write. */
  readOnly: boolean
}

export const CHANGED =
  "This ticket changed since you opened it. Read it again before you send."
export const UNCONFIRMED =
  "Could not confirm the save. Check the ticket before you try again."
const STALE = "Not saved. The tickets on screen are no longer current."

/**
 * Codes that say the update was not made. Any other failure may still have
 * been saved (the SDK's errors.md, Mutation save failures), so it is checked.
 */
const REFUSED = new Set([
  "current_user_unavailable",
  "data_source_access_failed",
  "does_not_exist",
  "duplicate_property",
  "grant_required",
  "invalid_page_update",
  "invalid_property_value",
  "invalid_sandbox_message",
  "not_initialized",
  "operation_not_allowed",
  "page_unavailable",
  "permission_denied",
  "property_id_mismatch",
  "request_send_failed",
  "unknown_data_source_key",
  "unmapped_data_source",
  "unmapped_property",
  "unsupported_operation",
  "unsupported_protocol_version",
])

const isBlank = (text: string) => text.trim() === ""

/** An answer needs a note (Q3). A rework does not (Q2). */
export function canSend(form: NoteForm) {
  return !form.sending && (form.kind === "rework" || !isBlank(form.text))
}

export function offers(kind: NoteKind, t: Ticket) {
  return kind === "answer" ? canAnswer(t) : canRework(t)
}

/** Whether the owner would still be answering what they read. */
function sameTicket(a: Ticket, b: Ticket) {
  return (
    a.status === b.status &&
    a.agentBlocked === b.agentBlocked &&
    a.ownerNote === b.ownerNote &&
    // Only a blocked ticket's line is a question.
    (!a.agentBlocked || a.agentStatus === b.agentStatus)
  )
}

const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error))

export class NoteDesk {
  private forms: readonly NoteForm[] = []
  private listeners = new Set<() => void>()

  constructor(readonly lock: BulkLock = oneRun) {}

  subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  snapshot = () => this.forms

  private set(forms: readonly NoteForm[]) {
    this.forms = forms
    for (const listener of this.listeners) listener()
  }

  private patch(id: string, patch: Partial<NoteForm>) {
    this.set(this.forms.map((f) => (f.id === id ? { ...f, ...patch } : f)))
  }

  get(id: string) {
    return this.forms.find((f) => f.id === id)
  }

  /** Opens with the unread note (F15). Changing the action keeps the text. */
  open(ticket: Ticket, kind: NoteKind) {
    const form = this.get(ticket.id)
    if (form?.sending || !offers(kind, ticket)) return
    if (form) return this.patch(ticket.id, { kind, error: "" })
    this.set([
      ...this.forms,
      {
        id: ticket.id,
        kind,
        text: ticket.ownerNote ?? "",
        seen: ticket,
        changed: false,
        sending: false,
        error: "",
      },
    ])
  }

  type(id: string, text: string) {
    if (!this.get(id)?.sending) this.patch(id, { text })
  }

  close(id: string) {
    if (!this.get(id)?.sending) this.set(this.forms.filter((f) => f.id !== id))
  }

  /**
   * Reads the ticket, then sends the note and the release in one update. It
   * never repeats that update. The text stays in the form unless it was saved.
   */
  async send(id: string, screen: () => NoteScreen): Promise<void> {
    const form = this.get(id)
    if (!form || !canSend(form) || this.lock.held) return
    const { ticket, page, readOnly } = screen()
    if (readOnly) return
    const seen = form.changed && ticket ? ticket : form.seen
    if (!ticket || !page || !offers(form.kind, ticket) || !sameTicket(seen, ticket))
      return this.patch(id, { error: CHANGED, changed: true })

    // Taken before the first await, so no bulk run can start in between.
    this.lock.set(true)
    this.patch(id, { sending: true, seen, changed: false, error: "" })
    let outcome: Partial<NoteForm> | null
    try {
      outcome = await this.save({ ...form, seen }, page, screen)
    } catch (error) {
      outcome = { error: `Not saved. ${messageOf(error)}` }
    }
    this.lock.set(false)
    this.patch(id, { sending: false, ...outcome })
    if (!outcome) this.close(id)
  }

  /** Returns null once saved, or what the form then shows. */
  private async save(
    { id, kind, text, seen }: NoteForm,
    page: NonNullable<NoteScreen["page"]>,
    screen: () => NoteScreen
  ): Promise<Partial<NoteForm> | null> {
    const note = isBlank(text) ? "" : text
    const before = await page.get()
    if (before.status === "error") return { error: `Not saved. ${before.error.message}` }
    const now = before.data.inTrash ? null : readTicket(id, before.data)
    if (!now || !offers(kind, now) || !sameTicket(seen, now))
      return { error: CHANGED, changed: true }
    if (screen().readOnly) return { error: STALE }

    const properties = kind === "answer" ? answerProperties(note) : reworkProperties(note)
    try {
      const result = await page.updateByKey({ properties })
      if (result.status === "success") return null
      if (REFUSED.has(result.error.code)) return { error: `Not saved. ${result.error.message}` }
    } catch {
      // Not known to have failed, so it is checked like a timeout.
    }
    try {
      const after = await page.get()
      const saved = after.status === "success" ? readTicket(id, after.data) : null
      const released = kind === "answer" ? saved?.agentBlocked === false : saved?.status === "Rework"
      if (released && saved?.ownerNote === note) return null
    } catch {
      // Still not known.
    }
    return { error: UNCONFIRMED }
  }
}
