// Now's keys and buttons with another tab chosen (specs/ENG-18, F6). Its panel
// is only hidden, so focus can stay inside it.
import assert from "node:assert/strict"
import { test } from "node:test"
import { createElement, type ReactElement, type ReactNode } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { ControlRoom } from "../blocks/control-room/src/ControlRoom.tsx"
import type { Ticket } from "../blocks/control-room/src/model.ts"
import { TabbedView, TABS, type Tab } from "../blocks/control-room/src/Tabs.tsx"

const triage: Ticket = {
  id: "page",
  key: "ENG-1",
  title: "t",
  status: "Triage",
  authorized: false,
  runner: "",
  route: "",
  blockedBy: [],
  blockedByTruncated: false,
  agentStatus: "",
  agentBlocked: false,
  attempts: null,
  priority: "",
  risk: "",
  source: "",
  pr: "",
  workstream: "",
  updated: null,
}

type Props = {
  children?: ReactNode
  onKeyDown?: (event: unknown) => void
  onClick?: () => void
}

/** The Now view as it stands inside the tabs, with a record of its writes. */
function now(tab: Tab) {
  const writes: unknown[] = []
  const page = { updateByKey: async (update: unknown) => (writes.push(update), { status: "success" }) }
  let room: ReactElement<Props> | undefined
  // Calling the view from a component keeps its handlers, which markup drops.
  function Probe() {
    room = ControlRoom({
      tickets: [triage],
      pages: new Map([[triage.id, page as never]]),
      readOnly: false,
    }) as ReactElement<Props>
    return room
  }
  renderToStaticMarkup(
    createElement(TabbedView, {
      tab,
      onSelect: () => {},
      now: createElement(Probe),
      ready: true,
      workstreamMapped: true,
    })
  )
  assert.ok(room)
  return { room, writes }
}

/** A key pressed with focus on the room itself, or on a button inside it. */
function press(room: ReactElement<Props>, key: string, on: "room" | "button" = "room") {
  const event = {
    key,
    metaKey: false,
    ctrlKey: false,
    altKey: false,
    defaultPrevented: false,
    target: { closest: () => (on === "button" ? {} : null) },
    preventDefault() {
      this.defaultPrevented = true
    },
  }
  room.props.onKeyDown?.(event)
  return event
}

/** Every button in the element tree that moves a triage ticket. */
function moves(node: ReactNode): ReactElement<Props>[] {
  if (Array.isArray(node)) return node.flatMap(moves)
  if (!node || typeof node !== "object" || !("props" in node)) return []
  const element = node as ReactElement<Props & { className?: string }>
  const own = element.type === "button" && element.props.className === "act"
  return [...(own ? [element] : []), ...moves(element.props.children)]
}

const others = TABS.filter((tab) => tab !== "Now")

test("F6: on Now, a triage key and a triage button each write", () => {
  const keyed = now("Now")
  press(keyed.room, "1")
  assert.equal(keyed.writes.length, 1)

  const clicked = now("Now")
  const buttons = moves(clicked.room)
  assert.equal(buttons.length, 4)
  buttons[0].props.onClick?.()
  assert.equal(clicked.writes.length, 1)
})

test("F6: on another tab, no key pressed in the hidden Now view writes", () => {
  for (const tab of others) {
    const { room, writes } = now(tab)
    for (const key of ["1", "2", "3", "4", "a", "j", "Enter", " "]) press(room, key)
    assert.deepEqual(writes, [], tab)
  }
})

test("F6: on another tab, a button left focused in Now is not activated or written from", () => {
  for (const tab of others) {
    const { room, writes } = now(tab)
    // Enter and Space activate a focused button unless the key press is cancelled.
    for (const key of ["Enter", " "]) assert.ok(press(room, key, "button").defaultPrevented, key)
    for (const button of moves(room)) button.props.onClick?.()
    assert.deepEqual(writes, [], tab)
  }
})

test("F6: on another tab, Tab still moves focus out of the hidden Now view", () => {
  assert.equal(press(now("Tickets").room, "Tab").defaultPrevented, false)
})
