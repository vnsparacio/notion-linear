import { NotionDataSource } from "@notionhq/custom-blocks/data-sources"
import type { NotionPage, PageTarget } from "@notionhq/custom-blocks/pages"
import { useContainingPage, usePage } from "@notionhq/custom-blocks/react"
import { useEffect, useState } from "react"
import { Header } from "./Header"
import { headerView, type Binding } from "./model"

const source = NotionDataSource.fromKey("tickets")

type Containing = NotionPage<Extract<PageTarget, { type: "containing_page" }>>

export function App() {
  const [binding, setBinding] = useState<Binding>({
    status: "success",
    type: "loading",
  })
  useEffect(() => source.subscribe(setBinding), [])
  const containing = useContainingPage()
  // The ages in the header grow while the page stays open.
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60_000)
    return () => clearInterval(timer)
  }, [])

  if (containing.status === "loading")
    return <Header view={headerView(binding, { type: "loading" })} />
  if (containing.status === "error" || containing.type !== "page") {
    const detail =
      containing.status === "error" ? containing.error.message : undefined
    return (
      <Header view={headerView(binding, { type: "unreadable", detail })} />
    )
  }
  return (
    <TicketHeader binding={binding} reference={containing.page} now={now} />
  )
}

/** Follows the page this block sits on, and redraws when a property changes. */
function TicketHeader(props: {
  binding: Binding
  reference: Containing
  now: number
}) {
  const page = usePage(props.reference)
  const read =
    page.status === "success"
      ? { type: "data" as const, getPropertyById: page.getPropertyById }
      : page.status === "error"
        ? { type: "unreadable" as const, detail: page.error.message }
        : { type: "loading" as const }
  return <Header view={headerView(props.binding, read, props.now)} />
}
