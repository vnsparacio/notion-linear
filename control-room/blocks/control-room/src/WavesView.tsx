/** @jsxRuntime automatic */
/** @jsxImportSource react */
// The Waves tab (specs/ENG-18). It reads and writes nothing of its own: it
// draws the rows it is handed, so the live query redraws it. The pragmas above
// let the plain-node tests render this file.
import { openPage } from "@notionhq/custom-blocks/navigation"
import type { NotionPage } from "@notionhq/custom-blocks/pages"
import { useMemo, useState } from "react"
import type { Ticket } from "./model"
import { waves, type Card } from "./waves"

export function WaveCard({ card, onPeek }: { card: Card; onPeek: (t: Ticket) => void }) {
  const { ticket, blockers, marks, warning } = card
  return (
    <li>
      <div className="line">
        <span className="key">{ticket.key}</span>
        <button type="button" className="title" onClick={() => onPeek(ticket)}>
          {ticket.title || "Untitled"}
        </button>
      </div>
      <div className="facts">
        <span className="chip">{ticket.status}</span>
        {ticket.workstream && <span className="chip">{ticket.workstream}</span>}
        {blockers.length > 0 && (
          <span className="chip">
            after {blockers.map((b) => b.ticket?.key || "unknown").join(", ")}
          </span>
        )}
        {marks.map((mark) => (
          <span className="chip warn" key={mark}>
            {mark}
          </span>
        ))}
      </div>
      {warning && <p className="warning">{warning}</p>}
    </li>
  )
}

function Wave({
  title,
  cards,
  onPeek,
}: {
  title: string
  cards: Card[]
  onPeek: (t: Ticket) => void
}) {
  return (
    <section aria-label={title}>
      <h3>{title}</h3>
      {cards.length === 0 && <p className="note">None.</p>}
      <ul className="cards">
        {cards.map((card) => (
          <WaveCard key={card.ticket.id} card={card} onPeek={onPeek} />
        ))}
      </ul>
    </section>
  )
}

export function WavesView({
  tickets,
  shown = tickets,
  onPeek,
}: {
  tickets: Ticket[]
  /** Those of the chosen project. Each is placed by all the tickets. */
  shown?: Ticket[]
  onPeek: (t: Ticket) => void
}) {
  const { started, now, next, later, width, depth } = useMemo(() => waves(tickets, shown), [tickets, shown])
  return (
    <div className="waves">
      <h2>
        Width {width} · Depth {depth}
      </h2>
      <div className="started">
        <Wave title="Started" cards={started} onPeek={onPeek} />
      </div>
      <div className="wave-columns">
        <Wave title="Can start now" cards={now} onPeek={onPeek} />
        <Wave title="After one merge" cards={next} onPeek={onPeek} />
        <Wave title="Later" cards={later} onPeek={onPeek} />
      </div>
    </div>
  )
}

export function Waves({
  tickets,
  shown,
  pages,
}: {
  tickets: Ticket[]
  shown?: Ticket[]
  pages: Map<string, NotionPage>
}) {
  const [error, setError] = useState("")

  async function peek(t: Ticket) {
    const page = pages.get(t.id)
    if (!page) return
    setError("")
    const result = await openPage(page, { mode: "side_peek" })
    if (result.status === "error") setError(result.error.message)
  }

  return (
    <>
      {error && (
        <p className="note error" role="alert">
          {error}
        </p>
      )}
      <WavesView tickets={tickets} shown={shown} onPeek={(t) => void peek(t)} />
    </>
  )
}
