/** @jsxRuntime automatic */
/** @jsxImportSource react */
// The Tickets tab: every ticket, grouped by status and filtered in the browser
// (specs/ENG-18). The list writes nothing; BulkAuthorize.tsx does that. The pragmas above let the plain-node tests
// render this file.
import { openPage } from "@notionhq/custom-blocks/navigation"
import type { NotionPage } from "@notionhq/custom-blocks/pages"
import { useEffect, useState } from "react"
import { keepSelected, selectable } from "./bulk"
import { BulkAuthorize } from "./BulkAuthorize"
import { ago, openBlockers, type Ticket } from "./model"
import {
  DEFAULT_FILTERS,
  filterOptions,
  groupByStatus,
  listedTickets,
  type Filters,
} from "./tickets"

// A select holds strings only. The "=" keeps a value named "none" apart from None.
const encode = (value: string | null) =>
  value === null ? "any" : value === "" ? "none" : `=${value}`
const decode = (value: string) =>
  value === "any" ? null : value === "none" ? "" : value.slice(1)

export function FilterBar({
  tickets,
  filters,
  workstreamMapped,
  onFilters,
}: {
  tickets: Ticket[]
  filters: Filters
  workstreamMapped: boolean
  onFilters: (filters: Filters) => void
}) {
  const options = filterOptions(tickets, filters)
  const fields = [
    ["workstream", "Workstream"],
    ["priority", "Priority"],
    ["runner", "Runner"],
  ] as const
  return (
    <div className="filters" role="group" aria-label="Filters">
      <label>
        Show
        <select
          value={filters.show}
          onChange={(e) => onFilters({ ...filters, show: e.target.value === "all" ? "all" : "open" })}
        >
          <option value="open">Open</option>
          <option value="all">All</option>
        </select>
      </label>
      {fields
        .filter(([field]) => field !== "workstream" || workstreamMapped)
        .map(([field, label]) => (
          <label key={field}>
            {label}
            <select
              value={encode(filters[field])}
              onChange={(e) => onFilters({ ...filters, [field]: decode(e.target.value) })}
            >
              <option value={encode(null)}>Any</option>
              {options[field].map((value) => (
                <option key={value} value={encode(value)}>
                  {value}
                </option>
              ))}
              <option value={encode("")}>None</option>
            </select>
          </label>
        ))}
    </div>
  )
}

export function TicketList({
  tickets,
  shown = tickets,
  filters,
  workstreamMapped,
  now,
  onPeek,
  selected,
  disabled,
  onToggle,
}: {
  tickets: Ticket[]
  /** Those of the chosen project. */
  shown?: Ticket[]
  filters: Filters
  workstreamMapped: boolean
  now: number
  onPeek: (ticket: Ticket) => void
  /** With onToggle, each ticket that can be authorized gets a checkbox. */
  selected?: ReadonlySet<string>
  disabled?: boolean
  onToggle?: (id: string) => void
}) {
  if (tickets.length === 0) return <p className="note">No tickets.</p>
  // Blockers are joined against every loaded ticket, not only the listed ones.
  const byId = new Map(tickets.map((t) => [t.id, t]))
  const groups = groupByStatus(listedTickets(shown, filters, workstreamMapped))
  if (groups.length === 0) return <p className="note">No ticket matches these filters.</p>
  return (
    <>
      {groups.map((group) => (
        <div className="group" key={group.status}>
          <h3>
            {group.status || "No status"}
            <span className="count">{group.tickets.length}</span>
          </h3>
          <ul>
            {group.tickets.map((t) => {
              const after = openBlockers(t, byId).map((b) => b.ticket?.key || "unknown")
              if (t.blockedByTruncated) after.push("unknown")
              const age = ago(t.updated, now)
              return (
                <li key={t.id} className="row">
                  <div className="line">
                    {onToggle && selectable(t) && (
                      <input
                        type="checkbox"
                        aria-label={`Select ${t.key || t.title || "Untitled"}`}
                        checked={selected?.has(t.id) ?? false}
                        disabled={disabled}
                        onChange={() => onToggle(t.id)}
                      />
                    )}
                    {t.key && <span className="key">{t.key}</span>}
                    <button type="button" className="title" onClick={() => onPeek(t)}>
                      {t.title || "Untitled"}
                    </button>
                    {t.priority && <span className="chip">{t.priority.toLowerCase()}</span>}
                    {t.workstream && <span className="chip">{t.workstream}</span>}
                    {after.length > 0 && <span className="chip warn">after {after.join(", ")}</span>}
                    {t.agentBlocked && <span className="chip warn">blocked</span>}
                    {age && <span className="age">{age}</span>}
                  </div>
                </li>
              )
            })}
          </ul>
        </div>
      ))}
    </>
  )
}

/** The filters live here, in memory only. The rows come from the live query. */
export function TicketsView({
  tickets,
  shown = tickets,
  pages,
  workstreamMapped,
  readOnly,
}: {
  tickets: Ticket[]
  /** Those of the chosen project. The rest are only read as blockers. */
  shown?: Ticket[]
  pages: Map<string, NotionPage>
  workstreamMapped: boolean
  /** The rows are from an earlier load, so nothing may be written. */
  readOnly: boolean
}) {
  const [filters, setFilters] = useState<Filters>(DEFAULT_FILTERS)
  const [error, setError] = useState("")
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60_000)
    return () => clearInterval(timer)
  }, [])

  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set())
  const listed = listedTickets(shown, filters, workstreamMapped)
  // A ticket that is hidden or stops being eligible is deselected for good.
  const kept = keepSelected(selected, listed)
  if (kept !== selected) setSelected(kept)

  function toggle(id: string) {
    if (readOnly) return
    const next = new Set(kept)
    if (!next.delete(id)) next.add(id)
    setSelected(next)
  }

  async function peek(t: Ticket) {
    const page = pages.get(t.id)
    if (!page) return
    const result = await openPage(page, { mode: "side_peek" })
    setError(result.status === "error" ? result.error.message : "")
  }

  return (
    <div className="list">
      <FilterBar
        tickets={shown}
        filters={filters}
        workstreamMapped={workstreamMapped}
        onFilters={setFilters}
      />
      {error && (
        <p className="note error" role="alert">
          {error}
        </p>
      )}
      <BulkAuthorize
        listed={listed}
        selected={kept}
        pages={pages}
        readOnly={readOnly}
        onDone={(ids) =>
          setSelected((old) => new Set([...old].filter((id) => !ids.includes(id))))
        }
      />
      <TicketList
        tickets={tickets}
        shown={shown}
        filters={filters}
        workstreamMapped={workstreamMapped}
        now={now}
        onPeek={(t) => void peek(t)}
        selected={kept}
        disabled={readOnly}
        onToggle={toggle}
      />
    </div>
  )
}
