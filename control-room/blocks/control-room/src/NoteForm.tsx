/** @jsxRuntime automatic */
/** @jsxImportSource react */
// The Answer and Send to rework form (specs/ENG-16). The pragmas above let the
// plain-node tests render this file.
import type { KeyboardEvent } from "react"
import { outOfRounds, type Ticket } from "./model"
import { canSend, type NoteForm } from "./note"

const COPY = {
  answer: {
    label: "Your answer",
    hint: "Saves your note and unticks Agent blocked. The next dispatch picks it up.",
  },
  rework: {
    label: "What should change",
    hint: "Saves your note and moves the ticket to Rework.",
  },
}

export function NoteFormView({
  form,
  ticket,
  locked,
  elsewhere,
  onType,
  onSend,
  onClose,
}: {
  form: NoteForm
  /** The ticket on screen now, which may no longer be the one that was opened. */
  ticket: Ticket | undefined
  /** Nothing may be written at this moment. */
  locked: boolean
  /** A bulk authorize is writing. */
  elsewhere: boolean
  onType: (text: string) => void
  onSend: () => void
  onClose: () => void
}) {
  const { label, hint } = COPY[form.kind]
  const send =
    form.kind === "answer"
      ? "Send answer"
      : form.text.trim()
        ? "Send to rework"
        : "Send to rework without a note"
  const newNote = ticket?.ownerNote && ticket.ownerNote !== form.seen.ownerNote ? ticket.ownerNote : ""

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    // An Esc that ends an input method's composition is not for the form.
    if (event.key !== "Escape" || event.nativeEvent?.isComposing) return
    event.preventDefault()
    event.stopPropagation()
    if (!form.sending) onClose()
  }

  return (
    <div className="gate note-form" aria-busy={form.sending} onKeyDown={onKeyDown}>
      <label>
        {label}
        <textarea
          key={form.kind}
          rows={4}
          value={form.text}
          readOnly={form.sending}
          autoFocus
          onChange={(event) => onType(event.target.value)}
        />
      </label>
      <p>{hint}</p>
      {form.kind === "rework" && ticket && outOfRounds(ticket) && (
        <p className="warn">Both fix rounds are used, so no worker will start.</p>
      )}
      {newNote && <p className="warn">The ticket now has another unread note: {newNote}</p>}
      {elsewhere && !form.sending && (
        <p role="status">A bulk authorize is writing. Wait for it to finish.</p>
      )}
      {form.error && (
        <p className="warn" role="alert">
          {form.error}
        </p>
      )}
      <div className="actions">
        <button type="button" className="act" disabled={form.sending} onClick={onClose}>
          Cancel
        </button>
        <button
          type="button"
          className="act primary"
          disabled={locked || elsewhere || !canSend(form)}
          onClick={onSend}
        >
          {send}
        </button>
      </div>
    </div>
  )
}
