/** @jsxRuntime automatic */
import { openExternalUrl } from "@notionhq/custom-blocks/navigation"
import { useState, type MouseEvent } from "react"
import type { Facts, Row } from "./facts"
import type { View } from "./model"

export function Header({ view }: { view: View }) {
  switch (view.phase) {
    case "loading":
      return <p className="note">Loading…</p>
    case "error":
      return (
        <p className="note" role="alert">
          {view.message}
        </p>
      )
    case "not_bound":
      return (
        <p className="note">
          Open this block's <strong>Data access</strong> settings, choose the
          Tickets database and map: {view.columns.join(", ")}.
        </p>
      )
    case "unmapped":
      return (
        <p className="note">
          In <strong>Data access</strong>, map these columns:{" "}
          {view.columns.join(", ")}.
        </p>
      )
    case "unreadable":
      return (
        <div className="note" role="alert">
          <p>This ticket cannot be read.</p>
          {view.detail && <p>{view.detail}</p>}
        </div>
      )
    case "unknown_status":
      return (
        <p className="note">
          The status "{view.status}" is not one this header knows.
        </p>
      )
    case "ready":
      return (
        <>
          <ol className="strip" aria-label="Lifecycle">
            {view.steps.map((step) => (
              <li
                key={step.name}
                aria-current={step.current ? "step" : undefined}
              >
                {step.name}
              </li>
            ))}
          </ol>
          {view.unmapped.length > 0 && (
            <p className="note">
              For the rest of this header, map these columns in{" "}
              <strong>Data access</strong>: {view.unmapped.join(", ")}.
            </p>
          )}
          {view.facts && <TicketFacts facts={view.facts} />}
        </>
      )
  }
}

function TicketFacts({ facts }: { facts: Facts }) {
  return (
    <>
      {facts.verdict !== null && (
        <p className="verdict">
          <strong>{facts.verdict}</strong>
          {facts.reasons && ` ${facts.reasons}`}
        </p>
      )}
      {facts.unread !== null && (
        <div className="unread">
          <p>The PR status could not be read.</p>
          <p className="raw">{facts.unread}</p>
        </div>
      )}
      <div className="panels">
        <section aria-label="Evidence">
          <Rows
            className="evidence"
            dimmed={facts.dimmed}
            rows={facts.evidence}
          />
        </section>
        <section aria-label="Run">
          <Rows className="run" rows={facts.run} />
        </section>
      </div>
    </>
  )
}

function Rows(props: { className: string; dimmed?: boolean; rows: Row[] }) {
  return (
    <dl
      className={props.className}
      data-dimmed={props.dimmed ? "true" : undefined}
    >
      {props.rows.map((row) => (
        <div
          key={row.name}
          className="row"
          data-passed={row.passed ? "true" : undefined}
        >
          <dt>{row.name}</dt>
          <dd>
            {row.link && <Link {...row.link} />}
            {row.text.slice(row.link?.text.length ?? 0)}
          </dd>
        </div>
      ))}
    </dl>
  )
}

/** Notion opens the address, after asking the viewer. */
function Link({ text, url }: { text: string; url: string }) {
  const [error, setError] = useState("")
  async function open(event: MouseEvent) {
    event.preventDefault()
    const result = await openExternalUrl(url)
    const failed =
      result.status === "error" && result.error.code !== "user_decline"
    setError(failed ? result.error.message : "")
  }
  return (
    <>
      <a href={url} onClick={open}>
        {text}
      </a>
      {error && <span role="alert"> {error}</span>}
    </>
  )
}
