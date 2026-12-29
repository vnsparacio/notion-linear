import {
  NotionDataSource,
  type DataSourceState,
} from "@notionhq/custom-blocks/data-sources"
import type { NotionPage } from "@notionhq/custom-blocks/pages"
import { useQuerySubscription } from "@notionhq/custom-blocks/react"
import { useEffect, useMemo, useState } from "react"
import { ControlRoom } from "./ControlRoom"
import type { Ticket } from "./model"
import { readTicket, REQUIRED } from "./notion"

const source = NotionDataSource.fromKey("tickets")
// One live query for every ticket. Blockers are joined in the browser, because
// the SDK has no "or" filter and cannot read the Dispatchable formula.
const query = source.createQuery()

export function App() {
  const [binding, setBinding] = useState<DataSourceState>({
    status: "success",
    type: "loading",
  })
  useEffect(() => source.subscribe(setBinding), [])
  const result = useQuerySubscription(query, { limit: 999 })

  const { tickets, pages } = useMemo(() => {
    const tickets: Ticket[] = []
    const pages = new Map<string, NotionPage>()
    for (const { data, page } of result.items) {
      const ticket = readTicket(page.target.pageId, data)
      if (!ticket) continue
      tickets.push(ticket)
      pages.set(ticket.id, page)
    }
    return { tickets, pages }
  }, [result.items])

  if (binding.status === "error")
    return <p className="note" role="alert">{binding.error.message}</p>
  if (binding.type === "loading") return <p className="note">Loading tickets…</p>
  if (binding.type === "unavailable")
    return (
      <p className="note" role="alert">
        The Tickets database is connected, but you cannot read it. Check your
        access in Notion.
      </p>
    )
  if (binding.type === "not_bound")
    return (
      <p className="note">
        Open this block's <strong>Data access</strong> settings and choose the
        Tickets database.
      </p>
    )
  const missing = Object.entries(REQUIRED).filter(
    ([key]) => !binding.getPropertyByKey(key)
  )
  if (missing.length)
    return (
      <p className="note">
        In <strong>Data access</strong>, map these columns:{" "}
        {missing.map(([, label]) => label).join(", ")}.
      </p>
    )
  if (result.status === "loading") return <p className="note">Loading tickets…</p>
  if (result.status === "error")
    return <p className="note" role="alert">{result.error.message}</p>

  const unreadable = result.items.length - tickets.length
  return (
    <>
      {result.hasMore && (
        <p className="note" role="status">
          Showing the first {result.items.length} tickets. Counts and blockers
          cover loaded tickets only.
        </p>
      )}
      {unreadable > 0 && (
        <p className="note" role="status">
          {unreadable} {unreadable === 1 ? "ticket is" : "tickets are"} left out
          because you cannot read its title or status.
        </p>
      )}
      <ControlRoom tickets={tickets} pages={pages} />
    </>
  )
}
