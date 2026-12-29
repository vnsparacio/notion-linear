// Bulk authorize on the Now view (specs/ENG-15, F15 and F44 to F50). Every
// write goes to a fake page: no test touches Notion.
import assert from "node:assert/strict"
import { test } from "node:test"
import { createElement, useState, type ReactElement, type ReactNode } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { oneRun, recommendedPair } from "../blocks/control-room/src/bulk.ts"
import { ControlRoom } from "../blocks/control-room/src/ControlRoom.tsx"
import type { Ticket } from "../blocks/control-room/src/model.ts"
import { NowSelected, TabbedView, TicketsSelected, type Tab } from "../blocks/control-room/src/Tabs.tsx"
import { TicketsView } from "../blocks/control-room/src/TicketsView.tsx"

function ticket(n: number, over: Partial<Ticket> = {}): Ticket {
  return {
    id: `p${n}`,
    key: `ENG-${n}`,
    title: `Title ${n}`,
    status: "Backlog",
    authorized: false,
    runner: "",
    route: "",
    recommendedRoute: "",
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
    ...over,
  }
}

const three = () => [ticket(1), ticket(2), ticket(3)]

type Props = {
  children?: ReactNode
  className?: string
  type?: string
  name?: string
  checked?: boolean
  disabled?: boolean
  "aria-label"?: string
  onChange?: () => void
  onClick?: () => void
  onKeyDown?: (event: unknown) => void
}
type Element = ReactElement<Props>

/** Every element in the tree, with the function components opened up. */
function all(node: ReactNode): Element[] {
  if (Array.isArray(node)) return node.flatMap(all)
  if (!node || typeof node !== "object" || !("props" in node)) return []
  const element = node as Element
  if (typeof element.type === "function")
    return all((element.type as (p: Props) => ReactNode)(element.props))
  return [element, ...all(element.props.children)]
}

const text = (node: ReactNode): string => {
  if (Array.isArray(node)) return node.map(text).join("")
  if (typeof node === "string" || typeof node === "number") return String(node)
  if (!node || typeof node !== "object" || !("props" in node)) return ""
  const element = node as Element
  if (typeof element.type === "function")
    return text((element.type as (p: Props) => ReactNode)(element.props))
  return text(element.props.children)
}

/** What the owner sees of the view after one step. */
function look(room: Element) {
  const elements = all(room)
  const buttons = elements.filter((e) => e.type === "button")
  const boxes = elements.filter((e) => e.type === "input" && e.props.type === "checkbox")
  const radios = elements.filter((e) => e.type === "input" && e.props.type === "radio")
  const button = (label: RegExp) => buttons.find((b) => label.test(text(b)))
  return {
    room,
    button,
    boxes,
    radios,
    box: (key: string) => boxes.find((b) => b.props["aria-label"] === `Select ${key}`),
    ticked: boxes.filter((b) => b.props.checked).map((b) => b.props["aria-label"]!.slice(7)),
    bar: elements.find((e) => e.props.className === "bulkbar"),
    panel: elements.find((e) => e.props.className === "bulkpanel"),
    gate: elements.find((e) => e.props.className === "gate"),
    result: elements.find((e) => e.props.className?.includes("bulkresult")),
    rowButtons: buttons.filter((b) => text(b) === "Authorize").length,
    checked: radios.findIndex((r) => r.props.checked),
  }
}
type Look = ReturnType<typeof look>
type Step = (now: Look) => void

/**
 * Runs the Now view through the steps in one server render, where a state change
 * inside a step draws the view again. Returns what is on screen at the end.
 */
function run(
  tickets: Ticket[],
  steps: Step[],
  options: { tab?: Tab; readOnly?: boolean; fail?: Record<string, string> } = {}
) {
  const writes: { id: string; properties: unknown }[] = []
  const pages = new Map(
    tickets.map((t) => [
      t.id,
      {
        updateByKey: async ({ properties }: { properties: unknown }) => {
          writes.push({ id: t.id, properties })
          const message = options.fail?.[t.id]
          return message ? { status: "error", error: { message } } : { status: "success" }
        },
      } as never,
    ])
  )
  let done = 0
  let seen: Look | undefined
  function Probe() {
    const [, redraw] = useState(0)
    const room = ControlRoom({ tickets, pages, readOnly: options.readOnly ?? false }) as Element
    seen = look(room)
    if (done < steps.length) {
      steps[done++](seen)
      redraw(done)
    }
    return room
  }
  renderToStaticMarkup(
    createElement(TabbedView, {
      tab: options.tab ?? "Now",
      onSelect: () => {},
      now: createElement(Probe),
      ready: true,
      workstreamMapped: true,
    })
  )
  assert.equal(done, steps.length)
  assert.ok(seen)
  return { ...seen, writes }
}

/** A key pressed with focus on the room itself. */
const press =
  (key: string): Step =>
  (now) =>
    now.room.props.onKeyDown?.({
      key,
      metaKey: false,
      ctrlKey: false,
      altKey: false,
      target: { closest: () => null },
      preventDefault() {},
    })

const tick =
  (key: string): Step =>
  (now) => {
    const box = now.box(key)
    assert.ok(box, `no checkbox for ${key}`)
    box.props.onChange?.()
  }

const click =
  (label: RegExp): Step =>
  (now) => {
    const button = now.button(label)
    assert.ok(button, `no button ${label}`)
    button.props.onClick?.()
  }

const pick =
  (index: number): Step =>
  (now) =>
    now.radios[index].props.onChange?.()

/**
 * Waits until the run that a step started has ended, however slow the machine.
 * The fixed wait before that is for the tests that expect no write: it gives a
 * wrong one time to show.
 */
async function settle() {
  await new Promise((resolve) => setTimeout(resolve, 20))
  const end = Date.now() + 10_000
  while (oneRun.held) {
    assert.ok(Date.now() < end, "the run has not ended")
    await new Promise((resolve) => setTimeout(resolve, 1))
  }
}

test("F45: each Authorize row has one checkbox labelled Select ENG-n, and no other row", () => {
  const view = run(
    [...three(), ticket(4, { status: "Triage" }), ticket(5, { status: "In Review" })],
    []
  )
  assert.deepEqual(
    view.boxes.map((b) => b.props["aria-label"]),
    ["Select ENG-1", "Select ENG-2", "Select ENG-3"]
  )
})

test("F45: ticking marks the row, apart from the selected row, and writes nothing", () => {
  const view = run(three(), [tick("ENG-2")])
  const rows = all(view.room)
    .filter((e) => e.type === "li" && e.props.className?.startsWith("row"))
    .map((e) => e.props.className)
  assert.deepEqual(rows, ["row selected", "row ticked", "row"])
  assert.equal(view.gate, undefined)
  assert.deepEqual(view.writes, [])
})

test("F46: X ticks and unticks the selected Authorize row", () => {
  assert.deepEqual(run(three(), [press("x")]).ticked, ["ENG-1"])
  assert.deepEqual(run(three(), [press("x"), press("x")]).ticked, [])
  assert.deepEqual(run(three(), [press("j"), press("X")]).ticked, ["ENG-2"])
})

test("F46: X on a row outside Authorize does nothing", () => {
  // Authorize is listed above Triage, so J goes from ENG-1 to ENG-9.
  const view = run([ticket(9, { status: "Triage" }), ticket(1)], [press("x"), press("j"), press("x")])
  assert.deepEqual(view.ticked, ["ENG-1"])
  const triage = run([ticket(9, { status: "Triage" })], [press("x")])
  assert.equal(triage.bar, undefined)
  assert.deepEqual(triage.writes, [])
})

test("F47: no bar with zero or one ticked; from two it counts, offers and clears", () => {
  assert.equal(run(three(), []).bar, undefined)
  assert.equal(run(three(), [tick("ENG-1")]).bar, undefined)
  const two = run(three(), [tick("ENG-1"), tick("ENG-2")])
  assert.ok(text(two.bar).includes("2 selected"))
  assert.ok(two.button(/^Authorize 2$/))
  assert.ok(two.button(/^Clear$/))
  const cleared = run(three(), [tick("ENG-1"), tick("ENG-2"), click(/^Clear$/)])
  assert.deepEqual([cleared.ticked, cleared.bar, cleared.writes], [[], undefined, []])
})

test("F47: Clear also closes the panel, so no tick is left to be written", () => {
  const view = run(three(), [tick("ENG-1"), tick("ENG-2"), press("a"), click(/^Clear$/)])
  assert.deepEqual([view.panel, view.ticked, view.writes], [undefined, [], []])
})

const rec = (n: number, over: Partial<Ticket> = {}) =>
  ticket(n, { recommendedRoute: "deep", ...over })

test("F48: a shared recommendation preselects with Claude, or with the shared Runner", () => {
  assert.deepEqual(recommendedPair([rec(1), rec(2)]), { runner: "Claude", route: "deep" })
  assert.deepEqual(recommendedPair([rec(1, { runner: "Codex" }), rec(2, { runner: "Codex" })]), {
    runner: "Codex",
    route: "deep",
  })
  assert.deepEqual(recommendedPair([rec(1, { route: "deep" }), rec(2)]), {
    runner: "Claude",
    route: "deep",
  })
})

test("F48: otherwise nothing is preselected", () => {
  const none = [
    [rec(1), ticket(2)],
    [rec(1), ticket(2, { recommendedRoute: "standard" })],
    [rec(1), rec(2, { route: "standard" })],
    [rec(1, { runner: "Codex" }), rec(2, { runner: "Claude" })],
    [rec(1, { runner: "Codex" }), rec(2)],
    [rec(1, { runner: "Local" }), rec(2, { runner: "Local" })],
    [ticket(1, { recommendedRoute: "pi" }), ticket(2, { recommendedRoute: "pi" })],
    [ticket(1), ticket(2)],
    [],
  ]
  for (const tickets of none) assert.equal(recommendedPair(tickets), null, JSON.stringify(tickets))
})

test("F48: the panel opens on the pair, and drops it when the ticks stop sharing it", () => {
  const tickets = [rec(1), rec(2), ticket(3)]
  const opened: Step[] = [tick("ENG-1"), tick("ENG-2"), click(/^Authorize 2$/)]
  const view = run(tickets, opened)
  assert.equal(view.checked, 1) // Claude · deep
  assert.ok(view.button(/^Authorize 2 tickets for Claude · deep$/))
  const mixed = run(tickets, [...opened, tick("ENG-3")])
  assert.equal(mixed.checked, -1)
  assert.equal(mixed.button(/^Authorize 3 tickets$/)?.props.disabled, true)
})

test("F44: confirming writes the gate once for each ticked ticket, and only those", async () => {
  const view = run(three(), [
    tick("ENG-1"),
    tick("ENG-3"),
    press("a"),
    pick(0),
    click(/^Authorize 2 tickets for/),
  ])
  await settle()
  assert.deepEqual(view.writes.map((w) => w.id), ["p1", "p3"])
  for (const { properties } of view.writes)
    assert.deepEqual(Object.keys(properties as object).sort(), [
      "authorized",
      "route",
      "runner",
      "status",
    ])
})

test("F44: a ticket that stops being eligible is deselected, named and not written", async () => {
  const tickets = three()
  const view = run(tickets, [
    tick("ENG-1"),
    tick("ENG-2"),
    tick("ENG-3"),
    press("a"),
    pick(0),
    // As the live query would: the row changes, then the view draws again.
    () => (tickets[1] = ticket(2, { agentBlocked: true })),
    press("j"),
    (now) => {
      assert.deepEqual(now.ticked, ["ENG-1", "ENG-3"])
      assert.ok(text(now.panel).includes("No longer selected: ENG-2"))
    },
    click(/^Authorize 2 tickets for/),
  ])
  await settle()
  assert.deepEqual(view.writes.map((w) => w.id), ["p1", "p3"])
})

test("F15, F49: with two ticked, A and Enter open the bulk panel and write nothing", async () => {
  for (const key of ["a", "Enter"]) {
    const view = run(three(), [tick("ENG-1"), tick("ENG-2"), press(key), press(key), press(key)])
    await settle()
    assert.ok(view.panel, key)
    assert.equal(view.gate, undefined)
    assert.deepEqual(view.writes, [])
  }
})

test("F49: A again keeps the pair already chosen", () => {
  const view = run(three(), [tick("ENG-1"), tick("ENG-2"), press("a"), pick(3), press("a")])
  assert.equal(view.checked, 3)
})

test("F49: a second tick closes the open gate and hides the rows' buttons", () => {
  const one = run(three(), [press("a"), tick("ENG-2")])
  assert.ok(one.gate)
  assert.equal(one.rowButtons, 2)
  const two = run(three(), [press("a"), tick("ENG-2"), tick("ENG-3")])
  assert.equal(two.gate, undefined)
  assert.equal(two.rowButtons, 0)
  const back = run(three(), [press("a"), tick("ENG-2"), tick("ENG-3"), tick("ENG-3")])
  assert.equal(back.gate, undefined)
  assert.equal(back.rowButtons, 3)
})

test("F15, F49: with one ticked, A and Enter follow the single gate", async () => {
  const view = run(three(), [tick("ENG-2"), press("a")])
  assert.ok(view.gate)
  assert.equal(view.panel, undefined)
  const written = run(three(), [tick("ENG-2"), press("Enter"), press("Enter")])
  await settle()
  assert.deepEqual(written.writes.map((w) => w.id), ["p1"])
})

test("F50: Cancel and Esc close the panel and keep the ticks", () => {
  for (const close of [click(/^Cancel$/), press("Escape")]) {
    const view = run(three(), [tick("ENG-1"), tick("ENG-2"), press("a"), close])
    assert.equal(view.panel, undefined)
    assert.deepEqual(view.ticked, ["ENG-1", "ENG-2"])
    assert.ok(view.bar)
  }
})

test("F50: moving the selection changes neither the panel nor the ticks", () => {
  const view = run(three(), [tick("ENG-1"), tick("ENG-2"), press("a"), press("j"), press("k")])
  assert.ok(view.panel)
  assert.deepEqual(view.ticked, ["ENG-1", "ENG-2"])
})

test("F50: below two ticked the panel closes, and stays closed", () => {
  const steps: Step[] = [tick("ENG-1"), tick("ENG-2"), press("a"), tick("ENG-2")]
  assert.equal(run(three(), steps).panel, undefined)
  assert.equal(run(three(), [...steps, tick("ENG-2")]).panel, undefined)
})

test("F50: during a write, Cancel, Esc, Clear, the checkboxes and X do nothing", async () => {
  const view = run(three(), [
    tick("ENG-1"),
    tick("ENG-2"),
    press("a"),
    pick(0),
    click(/^Authorize 2 tickets for/),
    (now) => {
      assert.ok(now.boxes.every((b) => b.props.disabled))
      assert.equal(now.button(/^Clear$/)?.props.disabled, true)
      assert.equal(now.button(/^Cancel$/)?.props.disabled, true)
      assert.equal(now.rowButtons, 0)
    },
    press("Escape"),
    press("x"),
    click(/^Clear$/),
    tick("ENG-3"),
    press("a"),
  ])
  assert.ok(view.panel)
  assert.deepEqual(view.ticked, ["ENG-1", "ENG-2"])
  await settle()
  assert.deepEqual(view.writes.map((w) => w.id), ["p1", "p2"])
})

test("F44: a failed write on Now stops the run", async () => {
  // The report that names it is BulkResult, tested in bulk.test.ts (F11).
  const view = run(
    three(),
    [tick("ENG-1"), tick("ENG-2"), press("a"), pick(0), click(/^Authorize 2 tickets for/)],
    { fail: { p1: "no access" } }
  )
  await settle()
  assert.deepEqual(view.writes.map((w) => w.id), ["p1"])
})

test("after a failed load the checkboxes, X and the keys that open a panel are off", async () => {
  const view = run(three(), [tick("ENG-1"), tick("ENG-2"), press("x"), press("a"), press("Enter")], {
    readOnly: true,
  })
  await settle()
  assert.ok(view.boxes.every((b) => b.props.disabled))
  assert.deepEqual([view.ticked, view.bar, view.panel, view.writes], [[], undefined, undefined, []])
})

test("rows that turn read-only disable the bar and the panel too", async () => {
  const options = { readOnly: false }
  const view = run(
    three(),
    [
      tick("ENG-1"),
      tick("ENG-2"),
      press("a"),
      pick(0),
      () => (options.readOnly = true),
      press("j"),
      (now) => {
        assert.equal(now.button(/^Authorize 2$/)?.props.disabled, true)
        assert.equal(now.button(/^Clear$/)?.props.disabled, true)
        assert.equal(now.button(/^Authorize 2 tickets for/)?.props.disabled, true)
      },
      click(/^Authorize 2 tickets for/),
    ],
    options
  )
  await settle()
  assert.deepEqual(view.writes, [])
})

test("on another tab, no key or button of bulk authorize writes", async () => {
  const view = run(
    three(),
    [tick("ENG-1"), tick("ENG-2"), press("x"), press("a"), press("Enter")],
    { tab: "Tickets" }
  )
  await settle()
  assert.equal(view.panel, undefined)
  assert.deepEqual(view.writes, [])
})

test("the radios of the Now panel are their own group, apart from the Tickets tab's", () => {
  const view = run(three(), [tick("ENG-1"), tick("ENG-2"), press("a")])
  assert.equal(view.radios.length, 6)
  assert.ok(view.radios.every((r) => r.props.name === "bulk-pair-now"))
})

// Both tabs stay mounted, so each view can confirm while the other's run writes.
type Name = "now" | "tickets"
type Both = Record<Name, Look>

/**
 * Both views over the same rows and pages, in one server render. Each context
 * is on, as each confirm happens while its own tab is the chosen one.
 */
function runBoth(tickets: Ticket[], steps: ((both: Both) => void)[]) {
  const writes: string[] = []
  const pages = new Map(
    tickets.map((t) => [
      t.id,
      {
        updateByKey: async () => {
          writes.push(t.id)
          return { status: "success" }
        },
      } as never,
    ])
  )
  let done = 0
  let seen: Both | undefined
  function Probe() {
    const [, redraw] = useState(0)
    const now = ControlRoom({ tickets, pages, readOnly: false }) as Element
    const list = TicketsView({ tickets, pages, readOnly: false, workstreamMapped: true }) as Element
    seen = { now: look(now), tickets: look(list) }
    if (done < steps.length) {
      steps[done++](seen)
      redraw(done)
    }
    return createElement("div", null, now, list)
  }
  renderToStaticMarkup(
    createElement(
      NowSelected.Provider,
      { value: true },
      createElement(TicketsSelected.Provider, { value: true }, createElement(Probe))
    )
  )
  assert.equal(done, steps.length)
  assert.ok(seen)
  return { ...seen, writes }
}

const on =
  (view: Name, step: Step) =>
  (both: Both) =>
    step(both[view])

/** Ticks both tickets, opens the panel and picks a pair. */
const ready = (view: Name, keys: string[]) => [
  ...keys.map((key) => on(view, tick(key))),
  on(view, view === "now" ? press("a") : click(/^Authorize selected$/)),
  on(view, pick(0)),
]
const confirm = (view: Name) => on(view, click(/^Authorize 2 tickets for/))

for (const [first, second] of [
  ["now", "tickets"],
  ["tickets", "now"],
] as [Name, Name][]) {
  test(`while ${first} writes, a confirm on ${second} writes no ticket twice`, async () => {
    const view = runBoth(three(), [
      ...ready(second, ["ENG-2", "ENG-3"]),
      ...ready(first, ["ENG-1", "ENG-2"]),
      confirm(first),
      confirm(second),
    ])
    await settle()
    assert.deepEqual(view.writes, ["p1", "p2"])
  })
}

test("while one view writes, the other's confirm is disabled and says why", async () => {
  runBoth(three(), [
    ...ready("tickets", ["ENG-2", "ENG-3"]),
    ...ready("now", ["ENG-1", "ENG-2"]),
    confirm("now"),
    ({ tickets }) => {
      assert.equal(tickets.button(/^Authorize 2 tickets for/)?.props.disabled, true)
      assert.ok(text(tickets.panel).includes("Another bulk authorize is writing"))
    },
  ])
  await settle()
})

test("once one view's run ends, the other view can start its own", async () => {
  const first = runBoth(three(), [...ready("now", ["ENG-1", "ENG-2"]), confirm("now")])
  await settle()
  assert.deepEqual(first.writes, ["p1", "p2"])
  const next = runBoth(three(), [...ready("tickets", ["ENG-2", "ENG-3"]), confirm("tickets")])
  await settle()
  assert.deepEqual(next.writes, ["p2", "p3"])
})
