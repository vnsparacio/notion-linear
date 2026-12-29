/** @jsxRuntime automatic */
/** @jsxImportSource react */
// The bar, the panel and the result of authorizing several tickets at once, on
// the Tickets tab (specs/ENG-18, F8 to F11) and on Now (specs/ENG-15, F44 to
// F50). The pragmas above let the plain-node tests render this file.
import type { NotionPage } from "@notionhq/custom-blocks/pages"
import { useContext, useEffect, useRef, useState, useSyncExternalStore } from "react"
import { BulkLock, BulkRun, PAIRS, type BulkReport, type Pair } from "./bulk"
import { bulkStore, type Screen } from "./bulkStore"
import type { Ticket } from "./model"
import { TicketsSelected } from "./Tabs"

const keyOf = (t: Ticket) => t.key || t.title || "Untitled"
const names = (tickets: Ticket[]) => tickets.map(keyOf).join(", ")
const count = (n: number) => `${n} ${n === 1 ? "ticket" : "tickets"}`

// Both views stay mounted, each with its own run, over the same tickets.
const oneRun = new BulkLock()

export function BulkBar({
  count: selected,
  disabled,
  onOpen,
  label = "Authorize selected",
  onClear,
  clearDisabled,
}: {
  count: number
  disabled: boolean
  onOpen: () => void
  label?: string
  /** With it, the bar also offers to untick every row. */
  onClear?: () => void
  clearDisabled?: boolean
}) {
  return (
    <div className="bulkbar">
      <span>{selected} selected</span>
      {selected < 2 && <span className="hint">Select two or more to authorize them together.</span>}
      <button type="button" className="act primary" disabled={disabled || selected < 2} onClick={onOpen}>
        {label}
      </button>
      {onClear && (
        <button type="button" className="act" disabled={clearDisabled} onClick={onClear}>
          Clear
        </button>
      )}
    </div>
  )
}

export function BulkPanel({
  tickets,
  dropped,
  pair,
  writing,
  elsewhere,
  readOnly,
  onPair,
  onConfirm,
  onCancel,
  name = "bulk-pair",
}: {
  /** Of the radio group, so that two mounted panels do not share one. */
  name?: string
  tickets: Ticket[]
  /** Selected when the panel opened or since, and no longer. */
  dropped: Ticket[]
  pair: Pair | null
  writing: boolean
  /** The other view's run is writing, so this one cannot start. */
  elsewhere?: boolean
  readOnly: boolean
  onPair: (pair: Pair) => void
  onConfirm: () => void
  onCancel: () => void
}) {
  const locked = writing || readOnly
  return (
    <section className="bulkpanel" aria-label="Authorize selected" aria-busy={writing}>
      <ul>
        {tickets.map((t) => (
          <li key={t.id}>
            <span className="key">{t.key}</span> {t.title || "Untitled"}
            {(t.runner || t.route) && (
              <span className="chip warn">has {[t.runner, t.route].filter(Boolean).join(" · ")}</span>
            )}
          </li>
        ))}
      </ul>
      {dropped.length > 0 && <p className="hint">No longer selected: {names(dropped)}</p>}
      <fieldset>
        <legend>Runner and Route for all of them</legend>
        {PAIRS.map((p) => (
          <label key={`${p.runner} ${p.route}`}>
            <input
              type="radio"
              name={name}
              checked={pair?.runner === p.runner && pair.route === p.route}
              disabled={locked}
              onChange={() => onPair(p)}
            />
            {p.runner} · {p.route}
          </label>
        ))}
      </fieldset>
      <p className="hint">
        One write per ticket, one at a time: Authorized, Runner, Route and Ready for Agent.
      </p>
      {elsewhere && (
        <p className="hint" role="status">
          Another bulk authorize is writing. Wait for it to finish.
        </p>
      )}
      <div className="actions">
        <button type="button" className="act" disabled={writing} onClick={onCancel}>
          Cancel
        </button>
        <button
          type="button"
          className="act primary"
          disabled={locked || elsewhere || !pair || tickets.length === 0}
          onClick={onConfirm}
        >
          {`Authorize ${count(tickets.length)}${pair ? ` for ${pair.runner} · ${pair.route}` : ""}`}
        </button>
      </div>
    </section>
  )
}

export function BulkResult({ report, onDismiss }: { report: BulkReport; onDismiss: () => void }) {
  const { written, skipped, failed, notStarted, stopped } = report
  const left = [...(failed ? [failed.ticket] : []), ...notStarted]
  const bad = failed !== null || stopped
  return (
    <div className={bad ? "note error bulkresult" : "note bulkresult"} role={bad ? "alert" : "status"}>
      <p>Authorized: {written.length ? names(written) : "none"}.</p>
      {skipped.length > 0 && <p>Skipped, no longer eligible or selected: {names(skipped)}.</p>}
      {left.length > 0 && <p>Not authorized: {names(left)}.</p>}
      {failed && (
        <p>
          The write for {keyOf(failed.ticket)} failed: {failed.message}
        </p>
      )}
      {stopped && <p>Stopped, because the tickets on screen are no longer current.</p>}
      {bad && <p>Nothing was undone.</p>}
      <button type="button" className="act" onClick={onDismiss}>
        Dismiss
      </button>
    </div>
  )
}

/**
 * One view's bulk authorize: the panel, the run and its result. The rows and
 * the selection belong to the view; this only writes.
 */
export function useBulk({
  listed,
  selected,
  pages,
  readOnly,
  tabSelected,
  onDone,
  preselect,
  name,
  onLeave,
}: {
  listed: Ticket[]
  selected: ReadonlySet<string>
  pages: Map<string, NotionPage>
  readOnly: boolean
  /** The view's tab is the chosen one. */
  tabSelected: boolean
  /** These were written or skipped, so they are no longer selected. */
  onDone: (ids: string[]) => void
  /** The pair that stands until the owner chooses one. */
  preselect?: (tickets: Ticket[]) => Pair | null
  name?: string
  /** A control was used that now goes away, or stops being enabled. */
  onLeave?: () => void
}) {
  const [run] = useState(() => new BulkRun(oneRun))
  const { writing, report } = useSyncExternalStore(run.subscribe, run.snapshot, run.snapshot)
  const held = useSyncExternalStore(oneRun.subscribe, oneRun.snapshot, oneRun.snapshot)
  // The tickets seen in the open panel, so that one that drops out is named.
  const [seen, setSeen] = useState<Map<string, Ticket> | null>(null)
  const [picked, setPicked] = useState<Pair | null>(null)
  const chosen = listed.filter((t) => selected.has(t.id))
  // While writing, the list is the run's own: written rows leave the selection.
  const shownTickets = writing ?? chosen
  const pair = picked ?? preselect?.(shownTickets) ?? null

  if (seen && chosen.some((t) => !seen.has(t.id)))
    setSeen(new Map([...seen, ...chosen.map((t) => [t.id, t] as const)]))

  // A run outlives a render, so it reads the screen through this. Only what is
  // still selected is written, so unchecking a ticket during a run leaves it out.
  const screen = useRef<Screen>({ listed: chosen, pages, readOnly })
  screen.current = { listed: chosen, pages, readOnly }
  const shown = useRef(true)
  useEffect(() => {
    shown.current = true
    return () => {
      shown.current = false
    }
  }, [])

  function open() {
    if (readOnly || writing) return
    run.dismiss()
    setPicked(null)
    setSeen(new Map(chosen.map((t) => [t.id, t])))
  }

  function cancel() {
    if (!run.snapshot().writing) setSeen(null)
  }

  async function confirm() {
    // Focus can stay on this button behind another tab, where it must do nothing.
    if (!tabSelected || readOnly || !pair || chosen.length === 0) return
    onLeave?.()
    const store = bulkStore(() => ({
      ...screen.current,
      readOnly: screen.current.readOnly || !shown.current,
    }))
    const done = await run.start(chosen, pair, store)
    if (!done) return
    setSeen(null)
    setPicked(null)
    onDone([...done.written, ...done.skipped].map((t) => t.id))
  }

  return {
    writing: writing !== null,
    /** The panel is up. */
    isOpen: seen !== null,
    open,
    cancel,
    panel: seen && (
      <BulkPanel
        name={name}
        tickets={shownTickets}
        dropped={writing ? [] : [...seen.values()].filter((t) => !selected.has(t.id))}
        pair={pair}
        writing={writing !== null}
        elsewhere={held && writing === null}
        readOnly={readOnly}
        onPair={setPicked}
        onConfirm={() => void confirm()}
        onCancel={() => {
          cancel()
          onLeave?.()
        }}
      />
    ),
    result: report && (
      <BulkResult
        report={report}
        onDismiss={() => {
          run.dismiss()
          onLeave?.()
        }}
      />
    ),
  }
}

/** Bulk authorize on the Tickets tab. */
export function BulkAuthorize(props: {
  listed: Ticket[]
  selected: ReadonlySet<string>
  pages: Map<string, NotionPage>
  readOnly: boolean
  onDone: (ids: string[]) => void
}) {
  const bulk = useBulk({ ...props, tabSelected: useContext(TicketsSelected) })
  const offered = bulk.isOpen || props.listed.length > 0
  return (
    <>
      {offered && (
        <BulkBar
          count={props.selected.size}
          disabled={props.readOnly || bulk.writing}
          onOpen={bulk.open}
        />
      )}
      {bulk.panel}
      {bulk.result}
    </>
  )
}
