/** @jsxRuntime automatic */
/** @jsxImportSource react */
// The tab bar and its panels (specs/ENG-18, F6). The pragmas above let the
// plain-node tests render this file.
import type { ReactNode } from "react"

export const TABS = ["Now", "Tickets", "Waves"] as const
export type Tab = (typeof TABS)[number]

export function TabBar({ tab, onSelect }: { tab: Tab; onSelect: (tab: Tab) => void }) {
  return (
    <div className="tabs" role="tablist" aria-label="Views">
      {TABS.map((name) => (
        <button
          key={name}
          type="button"
          role="tab"
          id={`tab-${name}`}
          aria-controls={`panel-${name}`}
          aria-selected={tab === name}
          onClick={() => onSelect(name)}
        >
          {name}
        </button>
      ))}
    </div>
  )
}

/**
 * Every panel stays mounted and only the chosen one shows, so the Now view
 * keeps its selection and open gate. Its keys are handled inside its own
 * panel, so no key pressed on another tab reaches it.
 */
export function TabbedView({
  tab,
  onSelect,
  now,
  ready,
  workstreamMapped,
}: {
  tab: Tab
  onSelect: (tab: Tab) => void
  now: ReactNode
  /** There are rows to show. Without them a load message stands above. */
  ready: boolean
  workstreamMapped: boolean
}) {
  const panel = (name: Tab, children: ReactNode) => (
    <div role="tabpanel" id={`panel-${name}`} aria-labelledby={`tab-${name}`} hidden={tab !== name}>
      {children}
    </div>
  )
  return (
    <>
      <TabBar tab={tab} onSelect={onSelect} />
      {panel("Now", now)}
      {panel("Tickets", ready && <p className="note">The Tickets list is not built yet.</p>)}
      {panel(
        "Waves",
        ready && (
          <>
            <p className="note">The Waves columns are not built yet.</p>
            {!workstreamMapped && (
              <p className="note">Map Workstream in Data access to see workstream warnings.</p>
            )}
          </>
        )
      )}
    </>
  )
}
