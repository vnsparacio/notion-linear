/** @jsxRuntime automatic */
/** @jsxImportSource react */
// The project picker above the tab bar (specs/ENG-18, F24 to F35 and F54
// to F57). Its rules are in projects.ts. The pragmas above let the plain-node tests render this file.
import { useMemo, useState, useSyncExternalStore } from "react"
import { oneRun, oneWrite } from "./bulk"
import type { Load } from "./load"
import type { Ticket } from "./model"
import { ALL, narrow, picker, recall, remember, toggle, type Names, type Picker } from "./projects"

const browser = () => window.localStorage
const NO_NAMES: Names = new Map()

/** The chosen projects, kept in this browser, and the tickets under them. */
export function useProject(projects: Load<Names>, projectMapped: boolean, tickets: Ticket[]) {
  const [remembered, setRemembered] = useState(() => recall(browser))
  const running = useSyncExternalStore(oneRun.subscribe, oneRun.snapshot, oneRun.snapshot)
  const saving = useSyncExternalStore(oneWrite.subscribe, oneWrite.snapshot, oneWrite.snapshot)
  const writing = running || saving
  const { phase } = projects
  const names = projects.phase === "ready" ? projects.rows : NO_NAMES
  const latest = useMemo(
    () => ({ names, ...picker({ phase, projectMapped, tickets, names, remembered }) }),
    [phase, names, projectMapped, tickets, remembered]
  )
  // A write keeps the picker it began with. Project rows that arrive during a
  // run would otherwise narrow it, and skip tickets the owner has confirmed.
  const [before, setBefore] = useState(latest)
  if (!writing && before !== latest) setBefore(latest)
  const current = writing ? before : latest

  return {
    ...current,
    disabled: writing,
    /** The tickets of the chosen projects. Join blockers with all of them. */
    shown: useMemo(() => narrow(tickets, current.choice, current.names), [tickets, current]),
    /** Changes what is ticked on screen, so an entry that is not offered goes. */
    onToggle(value: string) {
      if (oneRun.held || oneWrite.held) return
      const choice = toggle(current.choice, value)
      setRemembered(choice)
      remember(browser, choice)
    },
  }
}

export function ProjectPicker({
  notice,
  entries,
  choice,
  disabled,
  onToggle,
}: Picker & { disabled: boolean; onToggle: (value: string) => void }) {
  if (notice)
    return (
      <p className="note" role="status">
        {notice}
      </p>
    )
  if (entries.length === 0) return null
  return (
    <fieldset className="project" disabled={disabled}>
      <legend>Project</legend>
      {entries.map(({ value, label }) => (
        <label key={value}>
          <input
            type="checkbox"
            checked={value === ALL ? choice.length === 0 : choice.includes(value)}
            onChange={() => onToggle(value)}
          />
          <span>{label}</span>
        </label>
      ))}
    </fieldset>
  )
}
