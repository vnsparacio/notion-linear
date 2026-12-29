// The Waves tab (specs/ENG-18, F7 and F12 to F20).
import assert from "node:assert/strict"
import { test } from "node:test"
import { createElement, type ReactElement, type ReactNode } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import type { Ticket } from "../blocks/control-room/src/model.ts"
import { TabbedView } from "../blocks/control-room/src/Tabs.tsx"
import { waves, type Waves } from "../blocks/control-room/src/waves.ts"
import { WaveCard, WavesView } from "../blocks/control-room/src/WavesView.tsx"

function ticket(n: number, over: Partial<Ticket> = {}): Ticket {
  return {
    id: `ENG-${n}`,
    key: `ENG-${n}`,
    title: `Ticket ${n}`,
    status: "Backlog",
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
    ...over,
  }
}

const by = (...n: number[]) => ({ blockedBy: n.map((i) => `ENG-${i}`) })

// Fixture W, from Examples in specs/ENG-18/spec.md.
const fixtureW = () => [
  ticket(12, { status: "Done", workstream: "control-room" }),
  ticket(19, { status: "In Review", workstream: "control-room" }),
  ticket(20, { workstream: "control-room", ...by(12) }),
  ticket(21, { workstream: "control-room" }),
  ticket(22, { workstream: "foundation", ...by(19, 20) }),
  ticket(23, { workstream: "foundation", ...by(22) }),
]

const keys = (cards: { ticket: Ticket }[]) => cards.map((c) => c.ticket.key)
const placed = (w: Waves) => ({
  started: keys(w.started),
  now: keys(w.now),
  next: keys(w.next),
  later: keys(w.later),
})
const all = (w: Waves) => [...w.started, ...w.now, ...w.next, ...w.later]
const card = (w: Waves, n: number) => all(w).find((c) => c.ticket.key === `ENG-${n}`)!

test("F12: free tickets can start now, one round away is After one merge, the rest Later", () => {
  const { now, next, later } = placed(waves(fixtureW()))
  assert.deepEqual(now, ["ENG-20", "ENG-21"])
  assert.deepEqual(next, ["ENG-22"])
  assert.deepEqual(later, ["ENG-23"])
})

test("F12: a ticket behind a blocker that is itself blocked is Later", () => {
  const w = waves([ticket(1), ticket(2, by(1)), ticket(3, by(1, 2))])
  assert.deepEqual(placed(w), { started: [], now: ["ENG-1"], next: ["ENG-2"], later: ["ENG-3"] })
})

test("F12: a started blocker that is itself blocked does not count as free", () => {
  const w = waves([ticket(1), ticket(2, { status: "In Progress", ...by(1) }), ticket(3, by(2))])
  assert.deepEqual(placed(w).later, ["ENG-3"])
})

test("F13: started tickets stand apart, and closed tickets appear nowhere", () => {
  const w = waves(fixtureW())
  assert.deepEqual(placed(w).started, ["ENG-19"])
  assert.equal(card(w, 19).ticket.status, "In Review")
  assert.ok(!keys(all(w)).includes("ENG-12"))
  assert.deepEqual(card(w, 22).blockers.map((b) => b.ticket?.key), ["ENG-19", "ENG-20"])
})

test("F13: each started status is in Started, each closed one nowhere", () => {
  const statuses = ["In Progress", "Rework", "In Review", "Merging", "Done", "Canceled", "Duplicate"]
  const w = waves(statuses.map((status, i) => ticket(i + 1, { status })))
  assert.deepEqual(placed(w), {
    started: ["ENG-1", "ENG-2", "ENG-3", "ENG-4"],
    now: [],
    next: [],
    later: [],
  })
})

const size = (w: Waves) => [w.width, w.depth]

test("F14: Width 2 and Depth 3 on fixture W, and 0 and 0 with no open ticket", () => {
  assert.deepEqual(size(waves(fixtureW())), [2, 3])
  assert.deepEqual(size(waves([])), [0, 0])
  assert.deepEqual(size(waves([ticket(12, { status: "Done" })])), [0, 0])
})

test("F14: width counts only unblocked Backlog and Ready for Agent tickets that can start", () => {
  const triage = waves([...fixtureW(), ticket(24, { status: "Triage" })])
  assert.ok(keys(triage.now).includes("ENG-24"))
  assert.equal(triage.width, 2)
  const watch = waves([ticket(1, { status: "Watch" }), ticket(2, { status: "Ready for Agent" })])
  assert.equal(watch.width, 1)
  const stuck = waves([ticket(1), ticket(2, { agentBlocked: true })])
  assert.deepEqual(keys(stuck.now), ["ENG-1", "ENG-2"])
  assert.equal(stuck.width, 1)
})

test("F14: depth counts tickets in the longest chain, started ones included", () => {
  const chain = [ticket(1, { status: "In Progress" }), ticket(2, by(1)), ticket(3, by(2)), ticket(4, by(3, 1))]
  assert.equal(waves(chain).depth, 4)
})

const warnings = (w: Waves) =>
  Object.fromEntries(all(w).filter((c) => c.warning).map((c) => [c.ticket.key, c.warning]))

test("F15: the tickets counted in width warn about each other, and no one else", () => {
  assert.deepEqual(warnings(waves(fixtureW())), {
    "ENG-20": "Same workstream as ENG-21",
    "ENG-21": "Same workstream as ENG-20",
  })
})

test("F15: with three, each names the other two", () => {
  const three = [1, 2, 3].map((n) => ticket(n, { workstream: "foundation" }))
  assert.deepEqual(warnings(waves(three)), {
    "ENG-1": "Same workstream as ENG-2, ENG-3",
    "ENG-2": "Same workstream as ENG-1, ENG-3",
    "ENG-3": "Same workstream as ENG-1, ENG-2",
  })
})

test("F15: no warning for an empty workstream or an uncounted ticket", () => {
  assert.deepEqual(warnings(waves([ticket(1), ticket(2)])), {})
  const uncounted = [
    ticket(1, { workstream: "a" }),
    ticket(2, { workstream: "a", status: "Triage" }),
    ticket(3, { workstream: "a", agentBlocked: true }),
    ticket(4, { workstream: "a", status: "In Review" }),
  ]
  assert.deepEqual(warnings(waves(uncounted)), {})
})

test("F18: a blocker that was not loaded puts the ticket and its dependent in Later", () => {
  const w = waves([ticket(1, by(99)), ticket(2, by(1))])
  assert.deepEqual(placed(w), { started: [], now: [], next: [], later: ["ENG-1", "ENG-2"] })
  assert.deepEqual(card(w, 1).marks, ["Blocker unknown"])
  assert.deepEqual(card(w, 2).marks, [])
  assert.equal(w.depth, 3) // the unknown blocker, ENG-1, ENG-2
})

test("F18: a blocker list too long to read is unknown, not free", () => {
  const w = waves([ticket(5, { blockedByTruncated: true }), ticket(6, by(5))])
  assert.deepEqual(placed(w).later, ["ENG-5", "ENG-6"])
  assert.deepEqual(card(w, 5).marks, ["Blocker unknown"])
  assert.equal(w.depth, 3)
  // Behind known free blockers the list is still not read in full.
  const known = waves([ticket(1), ticket(2, { blockedByTruncated: true, ...by(1) })])
  assert.deepEqual(placed(known).later, ["ENG-2"])
  assert.equal(known.depth, 2)
})

const loop = () => [ticket(30, by(31)), ticket(31, by(30)), ticket(32, by(30))]

test("F19: tickets that block each other are Later, marked, and left out of depth", () => {
  const w = waves([...loop(), ticket(1), ticket(2, by(1))])
  assert.deepEqual(keys(w.later), ["ENG-30", "ENG-31", "ENG-32"])
  assert.deepEqual(card(w, 30).marks, ["Blocker loop"])
  assert.deepEqual(card(w, 31).marks, ["Blocker loop"])
  assert.deepEqual(card(w, 32).marks, [])
  assert.equal(w.depth, 2)
  assert.deepEqual(size(waves(loop())), [0, 0])
})

test("F19: a ticket that blocks itself is a loop, and a closed ticket breaks one", () => {
  assert.deepEqual(card(waves([ticket(1, by(1))]), 1).marks, ["Blocker loop"])
  const w = waves([ticket(1, by(2)), ticket(2, { status: "Done", ...by(1) })])
  assert.deepEqual(keys(w.now), ["ENG-1"])
})

test("F19: a long loop and a long chain do not overflow the stack", () => {
  const n = 999
  const long = Array.from({ length: n }, (_, i) => ticket(i + 1, by(((i + 1) % n) + 1)))
  assert.equal(waves(long).later.length, n)
  const chain = Array.from({ length: n }, (_, i) => ticket(i + 1, i ? by(i) : {}))
  assert.equal(waves(chain).depth, n)
})

test("F17: each column is ordered by priority, then number", () => {
  const w = waves([
    ticket(1, { updated: "2026-12-29T00:00:00Z" }),
    ticket(2, { priority: "Low" }),
    ticket(3, { priority: "Urgent" }),
    ticket(4, { priority: "Low", updated: "2026-01-01T00:00:00Z" }),
    ticket(5, { status: "Rework" }),
    ticket(6, { status: "In Review", priority: "High" }),
  ])
  assert.deepEqual(keys(w.now), ["ENG-3", "ENG-2", "ENG-4", "ENG-1"])
  assert.deepEqual(keys(w.started), ["ENG-6", "ENG-5"])
})

const render = (tickets: Ticket[]) =>
  renderToStaticMarkup(createElement(WavesView, { tickets, onPeek: () => {} }))
const words = (html: string) => html.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim()

test("F14: the header reads Width and Depth", () => {
  assert.ok(render(fixtureW()).includes("Width 2 · Depth 3"))
  assert.ok(render([]).includes("Width 0 · Depth 0"))
})

test("F17: a card shows number, title, status, workstream and open blockers", () => {
  const w = waves([ticket(19, { status: "In Review" }), ticket(22, { workstream: "foundation", priority: "High", runner: "Claude", ...by(19, 99) })])
  const html = renderToStaticMarkup(createElement(WaveCard, { card: card(w, 22), onPeek: () => {} }))
  assert.equal(words(html), "ENG-22 Ticket 22 Backlog foundation after ENG-19, unknown Blocker unknown")
})

test("F17: the only control on a card opens the ticket", () => {
  const html = render(fixtureW())
  assert.equal(html.match(/<button/g)?.length, 5)
  assert.ok(!/<(input|select|textarea|a)\b/.test(html))

  const peeked: string[] = []
  const tree = WaveCard({ card: card(waves([ticket(1)]), 1), onPeek: (t) => peeked.push(t.key) })
  const buttons: ReactElement<{ onClick(): void }>[] = []
  const walk = (node: ReactNode) => {
    if (Array.isArray(node)) return node.forEach(walk)
    if (!node || typeof node !== "object" || !("props" in node)) return
    const element = node as ReactElement<{ children?: ReactNode; onClick(): void }>
    if (element.type === "button") buttons.push(element)
    walk(element.props.children)
  }
  walk(tree)
  assert.equal(buttons.length, 1)
  buttons[0].props.onClick()
  assert.deepEqual(peeked, ["ENG-1"])
})

test("F20: with no workstream there is no warning and no workstream chip", () => {
  const unmapped = fixtureW().map((t) => ({ ...t, workstream: "" }))
  const html = render(unmapped)
  assert.ok(!html.includes("Same workstream"))
  assert.ok(!html.includes("control-room") && !html.includes("foundation"))
  assert.ok(html.includes("Width 2 · Depth 3"))
})

test("F7: the view holds nothing of its own, so new rows redraw it", () => {
  const before = render([ticket(1)])
  const after = render([ticket(1, { title: "Renamed", status: "In Progress" })])
  assert.ok(before.includes("Ticket 1"))
  assert.ok(after.includes("Renamed") && !after.includes("Ticket 1"))
})

test("F13: the Waves panel holds the view, with Started above the columns", () => {
  const html = renderToStaticMarkup(
    createElement(TabbedView, {
      tab: "Waves",
      onSelect: () => {},
      now: null,
      waves: createElement(WavesView, { tickets: fixtureW(), onPeek: () => {} }),
      ready: true,
      workstreamMapped: true,
    })
  )
  const panel = html.slice(html.indexOf('id="panel-Waves"'))
  const at = ["Started", "Can start now", "After one merge", "Later"].map((h) => panel.indexOf(`>${h}</h`))
  assert.ok(at.every((i, n) => i > (at[n - 1] ?? 0)), String(at))
})
