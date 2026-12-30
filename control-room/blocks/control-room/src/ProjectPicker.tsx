/** @jsxRuntime automatic */
/** @jsxImportSource react */
// The project picker above the tab bar (specs/ENG-18, F24 to F35 and F54
// to F63). Its rules are in projects.ts. The pragmas above let the plain-node tests render this file.
import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type FocusEvent,
  type KeyboardEvent,
} from "react"
import { oneRun, oneWrite } from "./bulk"
import type { Load } from "./load"
import type { Ticket } from "./model"
import {
  ALL,
  buttonText,
  chosenLabels,
  FILTER_ABOVE,
  matching,
  narrow,
  picker,
  recall,
  remember,
  toggle,
  type Names,
  type Picker,
} from "./projects"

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
  const [open, setOpen] = useState(false)
  const pickerRef = useRef<HTMLDivElement>(null)
  const buttonRef = useRef<HTMLButtonElement>(null)
  const listId = useId()

  useEffect(() => {
    if (!open) return
    const close = () => setOpen(false)
    const onPress = (event: PointerEvent) => {
      if (!pickerRef.current?.contains(event.target as Node)) close()
    }
    document.addEventListener("pointerdown", onPress, true)
    // A press on the Notion page is not seen here, but it takes the focus.
    window.addEventListener("blur", close)
    return () => {
      document.removeEventListener("pointerdown", onPress, true)
      window.removeEventListener("blur", close)
    }
  }, [open])

  if (notice)
    return (
      <p className="note" role="status">
        {notice}
      </p>
    )
  if (entries.length === 0) return null

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (!open || event.key !== "Escape" || event.nativeEvent.isComposing) return
    setOpen(false)
    buttonRef.current?.focus()
  }

  function onBlur(event: FocusEvent<HTMLDivElement>) {
    // Null when what was pressed takes no focus, inside the list too.
    const to = event.relatedTarget
    if (to && !event.currentTarget.contains(to)) setOpen(false)
  }

  const labels = chosenLabels({ entries, choice })
  // Keep this outside the Now view: its keys act on tickets (F63).
  return (
    <fieldset className="project" disabled={disabled}>
      <legend>Project</legend>
      <div className="project-picker" ref={pickerRef} onKeyDown={onKeyDown} onBlur={onBlur}>
        <button
          type="button"
          ref={buttonRef}
          aria-expanded={open}
          aria-controls={open ? listId : undefined}
          title={labels.join(", ") || undefined}
          onClick={() => setOpen(!open)}
        >
          <span>{buttonText(labels)}</span>
        </button>
        {open && <Entries id={listId} entries={entries} choice={choice} onToggle={onToggle} />}
      </div>
    </fieldset>
  )
}

/** The open list. Its filter goes with it when it closes. */
function Entries({
  id,
  entries,
  choice,
  onToggle,
}: Pick<Picker, "entries" | "choice"> & { id: string; onToggle: (value: string) => void }) {
  const [text, setText] = useState("")
  const filterRef = useRef<HTMLInputElement>(null)
  useEffect(() => {
    // On touch this would bring up the keyboard, over the list.
    if (window.matchMedia("(pointer: fine)").matches) filterRef.current?.focus()
  }, [])

  const filtered = entries.length - 1 > FILTER_ABOVE
  const listed = filtered ? matching(entries, text) : entries
  return (
    <div className="project-list" id={id}>
      {filtered && (
        <input
          type="text"
          ref={filterRef}
          aria-label="Filter projects"
          placeholder="Filter projects"
          value={text}
          onChange={(event) => setText(event.target.value)}
        />
      )}
      <div className="project-entries">
        {listed.map(({ value, label }) => (
          <label key={value}>
            <input
              type="checkbox"
              checked={value === ALL ? choice.length === 0 : choice.includes(value)}
              onChange={() => onToggle(value)}
            />
            <span>{label}</span>
          </label>
        ))}
        {listed.length === 1 && <p role="status">No match.</p>}
      </div>
    </div>
  )
}
