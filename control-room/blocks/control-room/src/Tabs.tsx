/** @jsxRuntime automatic */
/** @jsxImportSource react */
// The tab bar and its panels (specs/ENG-18, F6). The pragmas above let the
// plain-node tests render this file.
import { createContext, type ReactNode } from "react"

export const TABS = ["Now", "Tickets", "Waves"] as const
export type Tab = (typeof TABS)[number]

/** Whether Now is the chosen tab. Its view does nothing while it is not. */
export const NowSelected = createContext(false)
/** The same for Tickets, whose confirm button writes nothing behind another tab. */
export const TicketsSelected = createContext(false)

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
 * keeps its selection and open gate. Focus can stay inside a hidden panel, so
 * Now reads NowSelected and ignores its keys behind another tab.
 */
export function TabbedView({
  tab,
  onSelect,
  now,
  tickets,
  ready,
  workstreamMapped,
  waves,
}: {
  tab: Tab
  onSelect: (tab: Tab) => void
  now: ReactNode
  tickets?: ReactNode
  /** There are rows to show. Without them a load message stands above. */
  ready: boolean
  workstreamMapped: boolean
  waves?: ReactNode
}) {
  const panel = (name: Tab, children: ReactNode) => (
    <div role="tabpanel" id={`panel-${name}`} aria-labelledby={`tab-${name}`} hidden={tab !== name}>
      {children}
    </div>
  )
  return (
    <>
      <TabBar tab={tab} onSelect={onSelect} />
      {panel("Now", <NowSelected.Provider value={tab === "Now"}>{now}</NowSelected.Provider>)}
      {panel(
        "Tickets",
        <TicketsSelected.Provider value={tab === "Tickets"}>
          {ready && tickets}
        </TicketsSelected.Provider>
      )}
      {panel(
        "Waves",
        ready && (
          <>
            {!workstreamMapped && (
              <p className="note">Map Workstream in Data access to see workstream warnings.</p>
            )}
            {waves}
          </>
        )
      )}
    </>
  )
}
