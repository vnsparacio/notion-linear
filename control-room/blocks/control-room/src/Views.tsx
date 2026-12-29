/** @jsxRuntime automatic */
/** @jsxImportSource react */
// Everything below the load messages: the project picker and the three tabs over
// the loaded tickets. The pragmas above let the plain-node tests render this file.
import type { NotionPage } from "@notionhq/custom-blocks/pages"
import { ControlRoom } from "./ControlRoom"
import type { Load } from "./load"
import type { Ticket } from "./model"
import { ProjectPicker, useProject } from "./ProjectPicker"
import type { Names } from "./projects"
import { TabbedView, type Tab } from "./Tabs"
import { TicketsView } from "./TicketsView"
import { Waves } from "./WavesView"

export type Loaded = {
  tickets: Ticket[]
  pages: Map<string, NotionPage>
  workstreamMapped: boolean
  ownerNoteMapped: boolean
  projectMapped: boolean
}

const NO_TICKETS: Ticket[] = []

export function Views({
  loaded,
  readOnly,
  projects,
  tab,
  onSelect,
}: {
  /** Null until the first load, and when the tickets cannot be shown. */
  loaded: Loaded | null
  /** The rows are from an earlier load, so nothing may be written. */
  readOnly: boolean
  /** Only the picker waits for these. */
  projects: Load<Names>
  tab: Tab
  onSelect: (tab: Tab) => void
}) {
  const project = useProject(projects, loaded?.projectMapped ?? false, loaded?.tickets ?? NO_TICKETS)
  // Keep these in place: ControlRoom holds the selection and the open gate.
  // Now shows every project until it follows the picker too (specs/ENG-15, F51).
  return (
    <>
      {loaded && <ProjectPicker {...project} />}
      <TabbedView
        tab={tab}
        onSelect={onSelect}
        ready={loaded !== null}
        workstreamMapped={loaded?.workstreamMapped ?? false}
        now={
          loaded && (
            <ControlRoom
              tickets={loaded.tickets}
              pages={loaded.pages}
              readOnly={readOnly}
              ownerNoteMapped={loaded.ownerNoteMapped}
            />
          )
        }
        tickets={
          loaded && (
            <TicketsView
              tickets={loaded.tickets}
              shown={project.shown}
              pages={loaded.pages}
              workstreamMapped={loaded.workstreamMapped}
              readOnly={readOnly}
            />
          )
        }
        waves={loaded && <Waves tickets={loaded.tickets} shown={project.shown} pages={loaded.pages} />}
      />
    </>
  )
}
