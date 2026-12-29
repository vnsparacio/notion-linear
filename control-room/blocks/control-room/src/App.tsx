import { NotionDataSource, type DataSourceQuery } from "@notionhq/custom-blocks/data-sources"
import type { NotionPage } from "@notionhq/custom-blocks/pages"
import { useEffect, useMemo, useState } from "react"
import { ControlRoom } from "./ControlRoom"
import { connect, feedsFor, freshFeeds, isMapped, readLoad, rowsToShow } from "./load"
import type { Ticket } from "./model"
import { PROJECTS_REQUIRED, readProjectName, readTicket, REQUIRED } from "./notion"
import { ProjectTrial } from "./ProjectTrial"
import { TabbedView, TABS, type Tab } from "./Tabs"
import { Waves } from "./WavesView"
import { TicketsView } from "./TicketsView"

const source = NotionDataSource.fromKey("tickets")
// One live query for every ticket. Blockers are joined in the browser, because
// the SDK has no "or" filter and cannot read the Dispatchable formula.
const query = source.createQuery()
// The project rows, for their names. Nothing below waits for them.
const projectSource = NotionDataSource.fromKey("projects")
const projectQuery = projectSource.createQuery()

/** The latest answers from one database. Each attempt subscribes again. */
function useFeeds(source: NotionDataSource, query: DataSourceQuery, attempt: number) {
  const [feeds, setFeeds] = useState(() => freshFeeds(0))
  useEffect(
    () =>
      connect(source, query, 999, (patch) =>
        setFeeds((old) => ({ ...feedsFor(old, attempt), ...patch }))
      ),
    [source, query, attempt]
  )
  return feedsFor(feeds, attempt)
}

export function App() {
  // "Try again" starts a new attempt, which subscribes again.
  const [attempt, setAttempt] = useState(0)
  const { binding, result } = useFeeds(source, query, attempt)
  const projects = useFeeds(projectSource, projectQuery, attempt)
  const [tab, setTab] = useState<Tab>(TABS[0])
  const workstreamMapped = isMapped(binding, "workstream")
  const ownerNoteMapped = isMapped(binding, "ownerNote")

  const loaded = useMemo(() => {
    const tickets: Ticket[] = []
    const pages = new Map<string, NotionPage>()
    for (const { data, page } of result.items) {
      const ticket = readTicket(page.target.pageId, data)
      if (!ticket) continue
      tickets.push(ticket)
      pages.set(ticket.id, page)
    }
    return {
      tickets,
      pages,
      count: result.items.length,
      hasMore: result.hasMore,
      workstreamMapped,
      ownerNoteMapped,
    }
  }, [result.items, result.hasMore, workstreamMapped, ownerNoteMapped])

  // The last good load stays on screen while a later one fails or is retried.
  const load = readLoad(binding, result, REQUIRED, loaded)
  const [kept, setKept] = useState<typeof loaded | null>(null)
  const shown = rowsToShow(kept, load)
  if (shown !== kept) setKept(shown)

  const names = useMemo(() => {
    const read = new Map<string, string>()
    for (const { data, page } of projects.result.items) {
      const name = readProjectName(data)
      if (name !== null) read.set(page.target.pageId, name)
    }
    return read
  }, [projects.result.items])
  const projectLoad = readLoad(projects.binding, projects.result, PROJECTS_REQUIRED, names)

  const unreadable = shown ? shown.count - shown.tickets.length : 0
  // Keep these in place: ControlRoom holds the selection and the open gate.
  // What stands above the tab bar is said on every tab.
  return (
    <>
      {load.phase === "loading" && <p className="note">Loading tickets…</p>}
      {load.phase === "error" && (
        <div className="note failed" role="alert">
          <p>{load.message}</p>
          <button className="act" onClick={() => setAttempt(attempt + 1)}>
            Try again
          </button>
        </div>
      )}
      {load.phase === "unavailable" && (
        <p className="note" role="alert">
          The Tickets database is connected, but you cannot read it. Check your
          access in Notion.
        </p>
      )}
      {load.phase === "not_bound" && (
        <p className="note">
          Open this block's <strong>Data access</strong> settings and choose the
          Tickets database.
        </p>
      )}
      {load.phase === "unmapped" && (
        <p className="note">
          In <strong>Data access</strong>, map these columns:{" "}
          {load.columns.join(", ")}.
        </p>
      )}
      {shown?.hasMore && (
        <p className="note" role="status">
          Showing the first {shown.count} tickets. Counts and blockers cover
          loaded tickets only.
        </p>
      )}
      {unreadable > 0 && (
        <p className="note" role="status">
          {unreadable} {unreadable === 1 ? "ticket is" : "tickets are"} left out
          because you cannot read its title or status.
        </p>
      )}
      {shown && (
        <ProjectTrial
          load={projectLoad}
          projectMapped={isMapped(binding, "project")}
          tickets={shown.tickets}
        />
      )}
      <TabbedView
        tab={tab}
        onSelect={setTab}
        ready={shown !== null}
        workstreamMapped={shown?.workstreamMapped ?? false}
        now={
          shown && (
            <ControlRoom
              tickets={shown.tickets}
              pages={shown.pages}
              readOnly={load.phase !== "ready"}
              ownerNoteMapped={shown.ownerNoteMapped}
            />
          )
        }
        tickets={
          shown && (
            <TicketsView
              tickets={shown.tickets}
              pages={shown.pages}
              workstreamMapped={shown.workstreamMapped}
              readOnly={load.phase !== "ready"}
            />
          )
        }
        waves={shown && <Waves tickets={shown.tickets} pages={shown.pages} />}
      />
    </>
  )
}
