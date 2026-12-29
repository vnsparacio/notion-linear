/** @jsxRuntime automatic */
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
        <ol className="strip" aria-label="Lifecycle">
          {view.steps.map((step) => (
            <li key={step.name} aria-current={step.current ? "step" : undefined}>
              {step.name}
            </li>
          ))}
        </ol>
      )
  }
}
