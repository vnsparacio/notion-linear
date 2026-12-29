/** @jsxRuntime automatic */
/** @jsxImportSource react */
// For the trial in specs/ENG-18/plan.md only, and to be deleted after it: what
// a deployed block can read of the projects, before the picker is built on it.
// It is read only, and its one write is a value kept in this browser. The
// pragmas above let the plain-node tests render this file.
import { useState } from "react"
import type { Load } from "./load"
import type { Ticket } from "./model"
import { ALL, narrow, picker, recall, remember, UNKNOWN, type Names } from "./projects"

export function ProjectTrial({
  load,
  projectMapped,
  tickets,
}: {
  load: Load<Names>
  projectMapped: boolean
  tickets: Ticket[]
}) {
  // Read what an earlier load kept, then keep a value for the next one.
  const [storage] = useState(() => {
    const before = recall(() => window.localStorage)
    const kept = remember(() => window.localStorage, before ?? ALL)
    if (!kept) return "blocked in this browser."
    return before === null ? "nothing kept yet. Reload the page once." : "kept from an earlier load."
  })
  const names: Names = load.phase === "ready" ? load.rows : new Map()
  const { notice, entries } = picker({
    phase: load.phase,
    projectMapped,
    tickets,
    names,
    remembered: null,
  })
  const linked = tickets.filter((t) => t.project !== "")
  const matched = linked.length - narrow(linked, UNKNOWN, names).length

  return (
    <section className="note" aria-label="Project trial" role="status">
      <strong>Project trial (ENG-61)</strong>
      <ul>
        {load.phase === "ready" ? (
          <li>Projects: {names.size} read.</li>
        ) : (
          <li>
            Projects: {load.phase}
            {load.phase === "error" && `: ${load.message}`}
          </li>
        )}
        {notice && <li>{notice}</li>}
        {entries.length > 0 && (
          <>
            <li>
              Relation ids: {matched} of {linked.length} match a project row.{" "}
              <strong>{linked.length === 0 ? "NOTHING TO MATCH" : matched === linked.length ? "MATCH" : "MISMATCH"}</strong>
            </li>
            <li>
              Tickets:{" "}
              {entries
                .filter((e) => e.value !== ALL)
                .map((e) => `${e.label} ${narrow(tickets, e.value, names).length}`)
                .join(", ")}
              .
            </li>
          </>
        )}
        <li>Browser storage: {storage}</li>
      </ul>
    </section>
  )
}
