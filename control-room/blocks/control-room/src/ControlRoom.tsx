/** @jsxRuntime automatic */
/** @jsxImportSource react */
// The pragmas above let the plain-node tests render this file.
import { openExternalUrl, openPage } from "@notionhq/custom-blocks/navigation"
import type { NotionPage } from "@notionhq/custom-blocks/pages"
import { useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore, type KeyboardEvent } from "react"
import { BULK_MIN, keepSelected, oneWrite, recommendedPair } from "./bulk"
import { BulkBar, useBulk } from "./BulkAuthorize"
import {
  ago,
  canAnswer,
  canRework,
  gateRoute,
  gateWrite,
  isAnswered,
  isSilent,
  needsYou,
  openBlockers,
  queueLength,
  routesFor,
  running,
  RUNNERS,
  stageCounts,
  TRIAGE_MOVES,
  upNext,
  waitReason,
  type Ticket,
} from "./model"
import { NoteDesk, type NoteForm, type NoteKind } from "./note"
import { NoteFormView } from "./NoteForm"
import { gateProperties, statusProperty } from "./notion"
import { outsideNotice } from "./projects"
import { NowSelected } from "./Tabs"

type Kind = "blocked" | "merge" | "authorize" | "triage"
type Row = { kind: Kind; ticket: Ticket }

const SECTIONS: { kind: Kind; title: string; hint: string }[] = [
  { kind: "blocked", title: "Agent blocked", hint: "a worker stopped and wrote what it needs" },
  { kind: "merge", title: "Merge", hint: "finished, waiting for your merge decision" },
  { kind: "authorize", title: "Authorize", hint: "backlog tickets waiting for your decision" },
  { kind: "triage", title: "Triage", hint: "filed by agents, not looked at yet" },
]

export function ControlRoom({
  tickets,
  shown = tickets,
  chosen = 0,
  pages,
  readOnly,
  ownerNoteMapped,
  desk: givenDesk,
}: {
  /** Every loaded ticket. Blockers are joined against these. */
  tickets: Ticket[]
  /** Those of the chosen projects: all that is listed, counted or written. */
  shown?: Ticket[]
  /** How many entries of the project picker are ticked. */
  chosen?: number
  pages: Map<string, NotionPage>
  /** The rows are from an earlier load, so nothing may be written. */
  readOnly: boolean
  /** Without the column, no ticket can be answered or sent to rework. */
  ownerNoteMapped: boolean
  /** The open notes. Tests pass their own, to look at it between renders. */
  desk?: NoteDesk
}) {
  const selectedTab = useContext(NowSelected)
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60_000)
    return () => clearInterval(timer)
  }, [])

  const byId = useMemo(() => new Map(tickets.map((t) => [t.id, t])), [tickets])
  const shownIds = useMemo(() => new Set(shown.map((t) => t.id)), [shown])
  const queue = useMemo(() => needsYou(shown), [shown])
  const outside = useMemo(() => outsideNotice(tickets, shown, chosen), [tickets, shown, chosen])
  const rows = useMemo<Row[]>(
    () => SECTIONS.flatMap(({ kind }) => queue[kind].map((ticket) => ({ kind, ticket }))),
    [queue]
  )
  const live = useMemo(() => running(shown), [shown])
  const next = useMemo(() => upNext(shown), [shown])

  const [selected, setSelected] = useState<string | null>(null)
  const [gate, setGate] = useState<{ id: string; runner: string; route: string } | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState("")
  const rootRef = useRef<HTMLDivElement>(null)

  const current = rows.find((r) => r.ticket.id === selected) ?? rows[0] ?? null

  // Ticked Authorize rows (specs/ENG-15, F44 to F50). A ticket that stops
  // being eligible, or that the project picker hides (F53), is unticked for good.
  const [ticked, setTicked] = useState<ReadonlySet<string>>(new Set())
  const kept = keepSelected(ticked, shown)
  if (kept !== ticked) setTicked(kept)
  const bulk = useBulk({
    listed: queue.authorize,
    selected: kept,
    pages,
    readOnly,
    tabSelected: selectedTab,
    preselect: recommendedPair,
    name: "bulk-pair-now",
    // Keys reach the view only while it has focus.
    onLeave: () => rootRef.current?.focus(),
    onDone: (ids) => setTicked((old) => new Set([...old].filter((id) => !ids.includes(id)))),
  })
  // Answer and Send to rework (specs/ENG-16).
  const [ownDesk] = useState(() => new NoteDesk())
  const desk = givenDesk ?? ownDesk
  const notes = useSyncExternalStore(desk.subscribe, desk.snapshot, desk.snapshot)
  const { lock } = desk
  const writingElsewhere = useSyncExternalStore(lock.subscribe, lock.snapshot, lock.snapshot)
  const sending = notes.some((f) => f.sending)
  // A send outlives a render, so it reads the screen through this.
  const latest = { byId, pages, locked: readOnly || !ownerNoteMapped || !selectedTab }
  const screen = useRef(latest)
  screen.current = latest
  const offered = (kind: NoteKind, t: Ticket) =>
    ownerNoteMapped && (kind === "answer" ? canAnswer(t) : canRework(t))

  // One way to write at a time: from two ticks on, and while their writes run,
  // there is no single gate (D11).
  const several = bulk.writing || kept.size >= BULK_MIN
  // A gate on a ticket the picker hides closes too (F53).
  if (gate && (several || !shownIds.has(gate.id))) setGate(null)
  if (!several && bulk.isOpen) bulk.cancel()
  // A single write under way must not be joined by a bulk one.
  const tickLocked = readOnly || busy !== null || sending || bulk.writing

  function toggle(id: string) {
    if (tickLocked || !selectedTab) return
    const next = new Set(kept)
    if (!next.delete(id)) next.add(id)
    setTicked(next)
  }

  function openBulk() {
    // An open panel keeps the pair the owner chose.
    if (!bulk.isOpen && busy === null) bulk.open()
    rootRef.current?.focus()
  }

  function clearTicks() {
    if (tickLocked || !selectedTab) return
    setTicked(new Set())
    bulk.cancel()
    rootRef.current?.focus()
  }

  function openGate(t: Ticket) {
    if (readOnly) return
    if (several) return openBulk()
    const runner = RUNNERS.includes(t.runner) ? t.runner : RUNNERS[0]
    const route = gateRoute(runner, t.route, t.recommendedRoute)
    setSelected(t.id)
    setGate({ id: t.id, runner, route })
  }

  async function write(t: Ticket, properties: ReturnType<typeof statusProperty>) {
    const page = pages.get(t.id)
    if (!page || busy || sending || readOnly || !selectedTab) return
    setBusy(t.id)
    setError("")
    oneWrite.set(true)
    const result = await page.updateByKey({ properties }).finally(() => oneWrite.set(false))
    setBusy(null)
    // The live query redraws the row; a failed write leaves it where it was.
    if (result.status === "error")
      setError(`${t.key || t.title}: ${result.error.message}`)
    else setGate(null)
    rootRef.current?.focus()
  }

  async function authorize(t: Ticket) {
    if (!gate || gate.id !== t.id) return openGate(t)
    await write(t, gateProperties(gateWrite(gate.runner, gate.route)))
  }

  function openNote(t: Ticket, kind: NoteKind) {
    if (readOnly || !selectedTab || !offered(kind, t)) return
    setSelected(t.id)
    desk.open(t, kind)
  }

  async function sendNote(id: string) {
    if (busy || !selectedTab) return
    await desk.send(id, () => ({
      ticket: screen.current.byId.get(id),
      page: screen.current.pages.get(id),
      readOnly: screen.current.locked,
    }))
    rootRef.current?.focus()
  }

  const noteForm = (form: NoteForm) => (
    <NoteFormView
      form={form}
      ticket={byId.get(form.id)}
      locked={latest.locked || busy !== null}
      elsewhere={writingElsewhere && !sending}
      onType={(text) => desk.type(form.id, text)}
      onSend={() => void sendNote(form.id)}
      onClose={() => {
        if (!selectedTab) return
        desk.close(form.id)
        rootRef.current?.focus()
      }}
    />
  )
  const noteOf = (id: string) => notes.find((f) => f.id === id)
  // A ticket can leave its row while its form is open. The text stays. A form
  // for a ticket the picker hides is kept too, but not drawn, so it cannot send.
  const strayNotes = notes.filter(
    (f) =>
      !(byId.has(f.id) && !shownIds.has(f.id)) &&
      !rows.some((r) => r.ticket.id === f.id && (r.kind === "blocked" || r.kind === "merge"))
  )

  async function peek(t: Ticket) {
    const page = pages.get(t.id)
    if (!page) return
    const result = await openPage(page, { mode: "side_peek" })
    if (result.status === "error") setError(result.error.message)
  }

  async function openPr(t: Ticket) {
    if (!t.pr) return peek(t)
    const result = await openExternalUrl(t.pr)
    if (result.status === "error" && result.error.code !== "user_decline")
      setError(result.error.message)
  }

  function primary(row: Row) {
    if (row.kind === "authorize") return several ? openBulk() : authorize(row.ticket)
    if (row.kind === "merge") return openPr(row.ticket)
    if (row.kind === "blocked" && offered("answer", row.ticket)) return openNote(row.ticket, "answer")
    return peek(row.ticket)
  }

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (!selectedTab) {
      // A button left focused here must not be pressed. Tab still moves away.
      if (event.key === "Enter" || event.key === " ") event.preventDefault()
      return
    }
    if (event.metaKey || event.ctrlKey || event.altKey) return
    const target = event.target as HTMLElement
    if (target.closest("button, a, input, select, textarea") && event.key !== "Escape") return
    if (event.key === "Escape") {
      if (bulk.writing) return
      bulk.cancel()
      setGate(null)
      if (current) desk.close(current.ticket.id)
      rootRef.current?.focus()
      return
    }
    if (!current) return
    const index = rows.indexOf(current)
    const move = (step: number) => {
      const to = rows[Math.min(rows.length - 1, Math.max(0, index + step))]
      setSelected(to.ticket.id)
      setGate(null)
    }
    const key = event.key.toLowerCase()
    if (key === "j" || event.key === "ArrowDown") move(1)
    else if (key === "k" || event.key === "ArrowUp") move(-1)
    else if (event.key === "Enter") void primary(current)
    else if (event.key === " ") void peek(current.ticket)
    else if (key === "a" && current.kind === "authorize") openGate(current.ticket)
    else if (key === "r" && offered("rework", current.ticket)) openNote(current.ticket, "rework")
    else if (key === "x" && current.kind === "authorize") toggle(current.ticket.id)
    else if (current.kind === "triage" && "1234".includes(event.key))
      void write(current.ticket, statusProperty(TRIAGE_MOVES[Number(event.key) - 1]))
    else return
    event.preventDefault()
  }

  return (
    <div className="room" ref={rootRef} tabIndex={0} onKeyDown={onKeyDown}>
      <ol className="stages" aria-label="Tickets by status">
        {stageCounts(shown).map(({ stage, count }) => (
          <li key={stage}>
            <span>{stage}</span>
            <strong>{count}</strong>
          </li>
        ))}
      </ol>

      {error && (
        <p className="note error" role="alert">
          {error}
        </p>
      )}

      <div className="columns">
        <section className="queue" aria-labelledby="needs-you">
          <header>
            <h2 id="needs-you">Needs you</h2>
            <span className="count">{queueLength(queue)}</span>
            <p className="keys" aria-hidden="true">
              <kbd>J</kbd> <kbd>K</kbd> move · <kbd>↵</kbd> act · <kbd>Space</kbd> peek ·{" "}
              <kbd>R</kbd> rework · <kbd>A</kbd> authorize · <kbd>X</kbd> tick · <kbd>1</kbd>–<kbd>4</kbd> triage
            </p>
          </header>

          {strayNotes.map((form) => (
            <div key={form.id}>
              <p className="note">
                {form.seen.key} {form.seen.title || "Untitled"} is no longer waiting on you. Your
                text is kept until you cancel.
              </p>
              {noteForm(form)}
            </div>
          ))}

          {rows.length === 0 && <p className="note">Nothing is waiting on you.</p>}
          {outside && (
            <p className="note" role="status">
              {outside}
            </p>
          )}

          {SECTIONS.map(({ kind, title, hint }) => {
            // The bulk panel and its result outlast the rows they are about.
            const tools =
              kind === "authorize" && (kept.size >= BULK_MIN || bulk.panel || bulk.result)
            if (queue[kind].length === 0 && !tools) return null
            return (
              <div className="group" key={kind}>
                {queue[kind].length > 0 && (
                  <h3 className={kind}>
                    {title} <small>{hint}</small>
                  </h3>
                )}
                {tools && (
                  <>
                    {kept.size >= BULK_MIN && (
                      <BulkBar
                        count={kept.size}
                        label={`Authorize ${kept.size}`}
                        disabled={tickLocked}
                        onOpen={openBulk}
                        clearDisabled={tickLocked}
                        onClear={clearTicks}
                      />
                    )}
                    {bulk.panel}
                    {bulk.result}
                  </>
                )}
                <ul>
                  {queue[kind].map((t) => {
                    const blockers = openBlockers(t, byId)
                    const open = gate?.id === t.id
                    const note = kind === "blocked" || kind === "merge" ? noteOf(t.id) : undefined
                    const noteButton = (action: NoteKind, label: string) =>
                      offered(action, t) &&
                      note?.kind !== action && (
                        <button
                          type="button"
                          className={action === "answer" ? "act warn" : "act"}
                          disabled={readOnly || note?.sending}
                          onClick={() => openNote(t, action)}
                        >
                          {label}
                        </button>
                      )
                    const isTicked = kind === "authorize" && kept.has(t.id)
                    return (
                      <li
                        key={t.id}
                        className={[
                          "row",
                          current?.ticket.id === t.id && "selected",
                          isTicked && "ticked",
                        ]
                          .filter(Boolean)
                          .join(" ")}
                        aria-busy={busy === t.id}
                        onClick={() => setSelected(t.id)}
                      >
                        <div className="line">
                          {kind === "authorize" && (
                            // The label is the touch target. Focus goes back to
                            // the view, since its keys ignore a field.
                            <label className="tick" onClick={() => rootRef.current?.focus()}>
                              <input
                                type="checkbox"
                                aria-label={`Select ${t.key || t.title || "Untitled"}`}
                                checked={isTicked}
                                disabled={tickLocked}
                                onChange={() => {
                                  toggle(t.id)
                                  rootRef.current?.focus()
                                }}
                              />
                            </label>
                          )}
                          <span className="key">{t.key}</span>
                          <button className="title" onClick={() => void peek(t)}>
                            {t.title || "Untitled"}
                          </button>
                          {kind === "blocked" && (t.runner || t.route) && (
                            <span className="chip">{[t.runner, t.route].filter(Boolean).join(" · ")}</span>
                          )}
                          {kind === "merge" && t.risk && <span className="chip">risk {t.risk.toLowerCase()}</span>}
                          {kind === "authorize" && (
                            <>
                              {t.priority && <span className="chip">{t.priority.toLowerCase()}</span>}
                              {t.risk && <span className="chip">risk {t.risk.toLowerCase()}</span>}
                              <span className={blockers.length ? "chip warn" : "chip"}>
                                {blockers.length
                                  ? `after ${blockers.map((b) => b.ticket?.key || "unknown").join(", ")}`
                                  : "no blockers"}
                              </span>
                            </>
                          )}
                          {kind === "triage" && t.source && <span className="chip">{t.source}</span>}
                          <span className="age">{ago(t.updated, now)}</span>
                          {kind === "blocked" && (
                            <span className="answers">
                              {noteButton("answer", "Answer")}
                              {noteButton("rework", "Send to rework")}
                              <button className="act" onClick={() => void peek(t)}>
                                Open ticket
                              </button>
                            </span>
                          )}
                          {kind === "merge" && (
                            <span className="answers">
                              {noteButton("rework", "Send to rework")}
                              <button className="act good" onClick={() => void openPr(t)}>
                                {t.pr ? "Open PR to merge" : "Open ticket"}
                              </button>
                            </span>
                          )}
                          {kind === "authorize" && !open && !several && (
                            <button
                              className="act primary"
                              disabled={readOnly}
                              onClick={() => openGate(t)}
                            >
                              Authorize
                            </button>
                          )}
                          {kind === "triage" && (
                            <span className="moves">
                              {TRIAGE_MOVES.map((status, i) => (
                                <button
                                  className="act"
                                  key={status}
                                  disabled={readOnly || busy !== null}
                                  onClick={() => void write(t, statusProperty(status))}
                                >
                                  {status === "Canceled" ? "Cancel" : status} <kbd>{i + 1}</kbd>
                                </button>
                              ))}
                            </span>
                          )}
                        </div>
                        {kind === "blocked" && t.agentStatus && <p className="ask">{t.agentStatus}</p>}
                        {!ownerNoteMapped &&
                          (kind === "blocked" || kind === "merge") &&
                          (canAnswer(t) || canRework(t)) && (
                            <p className="hint">Map Owner note in Data access to answer here.</p>
                          )}
                        {note && noteForm(note)}
                        {open && gate && (
                          <div className="gate">
                            <fieldset>
                              <legend>Runner</legend>
                              {RUNNERS.map((runner) => (
                                <button
                                  key={runner}
                                  aria-pressed={gate.runner === runner}
                                  onClick={() =>
                                    setGate({
                                      id: t.id,
                                      runner,
                                      route: gateRoute(runner, gate.route, t.recommendedRoute),
                                    })
                                  }
                                >
                                  {runner}
                                </button>
                              ))}
                            </fieldset>
                            <fieldset>
                              <legend>Route</legend>
                              {routesFor(gate.runner).map((route) => (
                                <button
                                  key={route}
                                  aria-pressed={gate.route === route}
                                  onClick={() => setGate({ ...gate, route })}
                                >
                                  {route === t.recommendedRoute ? `${route} (recommended)` : route}
                                </button>
                              ))}
                            </fieldset>
                            <p>
                              One write: Authorized, Runner, Route and Ready for Agent.{" "}
                              {blockers.length
                                ? `It starts when ${blockers.map((b) => b.ticket?.key || "its blocker").join(", ")} ${blockers.length === 1 ? "is" : "are"} done.`
                                : "The next dispatch poll picks it up."}
                            </p>
                            <button className="act" onClick={() => setGate(null)}>
                              Cancel
                            </button>
                            <button
                              className="act primary"
                              disabled={readOnly || busy !== null}
                              autoFocus
                              onClick={() => void authorize(t)}
                            >
                              Authorize for {gate.runner} · {gate.route}
                            </button>
                          </div>
                        )}
                      </li>
                    )
                  })}
                </ul>
              </div>
            )
          })}
        </section>

        <aside>
          <section aria-labelledby="running">
            <header>
              <h2 id="running">Running</h2>
              <span className="count">{live.length}</span>
            </header>
            {live.length === 0 && <p className="note">No ticket is in progress.</p>}
            <ul className="cards">
              {live.map((t) => (
                <li key={t.id}>
                  <div className="line">
                    <span className="key">{t.key}</span>
                    <button className="title" onClick={() => void peek(t)}>
                      {t.title || "Untitled"}
                    </button>
                  </div>
                  {isAnswered(t) ? (
                    <p className="status">Answered, waiting for a worker</p>
                  ) : (
                    t.agentStatus && <p className="status">{t.agentStatus}</p>
                  )}
                  <p className="meta">
                    <span>{[t.runner, t.route].filter(Boolean).join(" · ")}</span>
                    {t.attempts !== null && <span>attempt {t.attempts}</span>}
                    {t.updated && (
                      <span className={isSilent(t, now) ? "quiet" : undefined}>
                        {isSilent(t, now) ? "silent" : "active"} {ago(t.updated, now)}
                      </span>
                    )}
                  </p>
                </li>
              ))}
            </ul>
          </section>

          <section aria-labelledby="up-next">
            <header>
              <h2 id="up-next">Up next</h2>
              <span className="count">{next.length}</span>
            </header>
            {next.length === 0 && <p className="note">Nothing is waiting for a worker.</p>}
            <ul className="cards">
              {next.map((t) => (
                <li key={t.id}>
                  <div className="line">
                    <span className="key">{t.key}</span>
                    <button className="title" onClick={() => void peek(t)}>
                      {t.title || "Untitled"}
                    </button>
                  </div>
                  <p className="meta">
                    <span>{[t.runner, t.route].filter(Boolean).join(" · ")}</span>
                    <span>{waitReason(t, byId)}</span>
                  </p>
                </li>
              ))}
            </ul>
          </section>
        </aside>
      </div>
    </div>
  )
}
