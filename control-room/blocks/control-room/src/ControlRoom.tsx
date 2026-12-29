/** @jsxRuntime automatic */
/** @jsxImportSource react */
// The pragmas above let the plain-node tests render this file.
import { openExternalUrl, openPage } from "@notionhq/custom-blocks/navigation"
import type { NotionPage } from "@notionhq/custom-blocks/pages"
import { useContext, useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react"
import {
  ago,
  gateRoute,
  gateWrite,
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
import { gateProperties, statusProperty } from "./notion"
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
  pages,
  readOnly,
}: {
  tickets: Ticket[]
  pages: Map<string, NotionPage>
  /** The rows are from an earlier load, so nothing may be written. */
  readOnly: boolean
}) {
  const selectedTab = useContext(NowSelected)
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60_000)
    return () => clearInterval(timer)
  }, [])

  const byId = useMemo(() => new Map(tickets.map((t) => [t.id, t])), [tickets])
  const queue = useMemo(() => needsYou(tickets), [tickets])
  const rows = useMemo<Row[]>(
    () => SECTIONS.flatMap(({ kind }) => queue[kind].map((ticket) => ({ kind, ticket }))),
    [queue]
  )
  const live = useMemo(() => running(tickets), [tickets])
  const next = useMemo(() => upNext(tickets), [tickets])

  const [selected, setSelected] = useState<string | null>(null)
  const [gate, setGate] = useState<{ id: string; runner: string; route: string } | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState("")
  const rootRef = useRef<HTMLDivElement>(null)

  const current = rows.find((r) => r.ticket.id === selected) ?? rows[0] ?? null

  function openGate(t: Ticket) {
    if (readOnly) return
    const runner = RUNNERS.includes(t.runner) ? t.runner : RUNNERS[0]
    const route = gateRoute(runner, t.route, t.recommendedRoute)
    setSelected(t.id)
    setGate({ id: t.id, runner, route })
  }

  async function write(t: Ticket, properties: ReturnType<typeof statusProperty>) {
    const page = pages.get(t.id)
    if (!page || busy || readOnly || !selectedTab) return
    setBusy(t.id)
    setError("")
    const result = await page.updateByKey({ properties })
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
    if (row.kind === "authorize") return authorize(row.ticket)
    if (row.kind === "merge") return openPr(row.ticket)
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
      setGate(null)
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
    else if (current.kind === "triage" && "1234".includes(event.key))
      void write(current.ticket, statusProperty(TRIAGE_MOVES[Number(event.key) - 1]))
    else return
    event.preventDefault()
  }

  return (
    <div className="room" ref={rootRef} tabIndex={0} onKeyDown={onKeyDown}>
      <ol className="stages" aria-label="Tickets by status">
        {stageCounts(tickets).map(({ stage, count }) => (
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
              <kbd>A</kbd> authorize · <kbd>1</kbd>–<kbd>4</kbd> triage
            </p>
          </header>

          {rows.length === 0 && <p className="note">Nothing is waiting on you.</p>}

          {SECTIONS.map(({ kind, title, hint }) =>
            queue[kind].length === 0 ? null : (
              <div className="group" key={kind}>
                <h3 className={kind}>
                  {title} <small>{hint}</small>
                </h3>
                <ul>
                  {queue[kind].map((t) => {
                    const blockers = openBlockers(t, byId)
                    const open = gate?.id === t.id
                    return (
                      <li
                        key={t.id}
                        className={current?.ticket.id === t.id ? "row selected" : "row"}
                        aria-busy={busy === t.id}
                        onClick={() => setSelected(t.id)}
                      >
                        <div className="line">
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
                            <button className="act warn" onClick={() => void peek(t)}>
                              Open ticket
                            </button>
                          )}
                          {kind === "merge" && (
                            <button className="act good" onClick={() => void openPr(t)}>
                              {t.pr ? "Open PR to merge" : "Open ticket"}
                            </button>
                          )}
                          {kind === "authorize" && !open && (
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
          )}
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
                  {t.agentStatus && <p className="status">{t.agentStatus}</p>}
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
