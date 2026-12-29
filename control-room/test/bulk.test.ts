// Bulk authorize on the Tickets tab (specs/ENG-18, F8 to F11, F16). Every write
// goes to a fake page: no test touches Notion.
import assert from "node:assert/strict"
import { test } from "node:test"
import { createElement, type ReactElement, type ReactNode } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { BulkBar, BulkPanel, BulkResult } from "../blocks/control-room/src/BulkAuthorize.tsx"
import { BulkRun, keepSelected, PAIRS, selectable } from "../blocks/control-room/src/bulk.ts"
import { bulkStore, type Screen } from "../blocks/control-room/src/bulkStore.ts"
import type { Ticket } from "../blocks/control-room/src/model.ts"
import { DEFAULT_FILTERS, listedTickets } from "../blocks/control-room/src/tickets.ts"
import { TicketList } from "../blocks/control-room/src/TicketsView.tsx"

function ticket(n: number, over: Partial<Ticket> = {}): Ticket {
  return {
    id: `p${n}`,
    key: `ENG-${n}`,
    title: `Title ${n}`,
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

const keys = (tickets: Ticket[]) => tickets.map((t) => t.key)
const PAIR = { runner: "Claude", route: "standard" }

/** A fake block: the rows on screen, and pages that record what is written. */
function fake(tickets: Ticket[], fail: Record<string, string> = {}) {
  const writes: { id: string; properties: unknown }[] = []
  const screen: Screen = { listed: tickets, readOnly: false, pages: new Map() }
  let afterWrite = (_id: string) => {}
  for (const t of tickets)
    screen.pages.set(t.id, {
      updateByKey: (async ({ properties }: { properties: unknown }) => {
        writes.push({ id: t.id, properties })
        afterWrite(t.id)
        return fail[t.id]
          ? { status: "error", error: { message: fail[t.id] } }
          : { status: "success" }
      }) as never,
    })
  return {
    writes,
    screen,
    store: bulkStore(() => screen),
    onWrite: (f: (id: string) => void) => (afterWrite = f),
    change: (id: string, over: Partial<Ticket>) =>
      (screen.listed = screen.listed.map((t) => (t.id === id ? { ...t, ...over } : t))),
  }
}

type Props = {
  children?: ReactNode
  type?: string
  checked?: boolean
  disabled?: boolean
  onChange?: () => void
  onClick?: () => void
}

function find(node: ReactNode, type: string): ReactElement<Props>[] {
  if (Array.isArray(node)) return node.flatMap((n) => find(n, type))
  if (!node || typeof node !== "object" || !("props" in node)) return []
  const element = node as ReactElement<Props>
  if (typeof element.type === "function")
    return find((element.type as (p: Props) => ReactNode)(element.props), type)
  return [...(element.type === type ? [element] : []), ...find(element.props.children, type)]
}

function list(
  tickets: Ticket[],
  over: { selected?: Set<string>; disabled?: boolean; toggled?: string[] } = {}
) {
  return TicketList({
    tickets,
    filters: DEFAULT_FILTERS,
    workstreamMapped: true,
    now: 0,
    onPeek: () => {},
    selected: over.selected ?? new Set(),
    disabled: over.disabled ?? false,
    onToggle: (id) => over.toggled?.push(id),
  })
}

test("F8: only an unauthorized, unblocked Backlog ticket can be selected", () => {
  const statuses = [
    "Triage", "Watch", "Ready for Agent", "In Progress", "Rework",
    "In Review", "Merging", "Done", "Canceled", "Duplicate",
  ]
  for (const status of statuses) assert.equal(selectable(ticket(1, { status })), false, status)
  assert.equal(selectable(ticket(1)), true)
  assert.equal(selectable(ticket(1, { authorized: true })), false)
  assert.equal(selectable(ticket(1, { agentBlocked: true })), false)
  // A blocker does not stop authorizing: the gate waits for it.
  assert.equal(selectable(ticket(1, { blockedBy: ["p2"] })), true)
})

test("F8: one checkbox for each eligible row, and no select-all", () => {
  const tickets = [ticket(1), ticket(2, { status: "In Progress" }), ticket(3, { authorized: true }), ticket(4)]
  const toggled: string[] = []
  const boxes = find(list(tickets, { selected: new Set(["p4"]), toggled }), "input")
  assert.deepEqual(boxes.map((b) => [b.props.type, b.props.checked, b.props.disabled]), [
    ["checkbox", false, false],
    ["checkbox", true, false],
  ])
  boxes[0].props.onChange?.()
  assert.deepEqual(toggled, ["p1"])
  const html = renderToStaticMarkup(list(tickets))
  assert.ok(html.includes('aria-label="Select ENG-1"'))
  assert.ok(!/select all/i.test(html))
})

test("F8: rows that are not current cannot be selected or authorized", () => {
  const boxes = find(list([ticket(1), ticket(2)], { disabled: true }), "input")
  assert.ok(boxes.every((b) => b.props.disabled))
  const [open] = find(createElement(BulkBar, { count: 2, disabled: true, onOpen: () => {} }), "button")
  assert.equal(open.props.disabled, true)
})

test("F8: a selected ticket that a filter hides or that stops being eligible is deselected", () => {
  const tickets = [ticket(1, { priority: "High" }), ticket(2), ticket(3)]
  const selected = new Set(["p1", "p2", "p3"])
  const listed = (filters = {}, rows = tickets) =>
    listedTickets(rows, { ...DEFAULT_FILTERS, ...filters }, true)
  assert.equal(keepSelected(selected, listed()), selected)
  assert.deepEqual([...keepSelected(selected, listed({ priority: "High" }))], ["p1"])
  assert.deepEqual(
    [...keepSelected(selected, listed({}, [tickets[0], ticket(2, { status: "In Progress" })]))],
    ["p1"]
  )
  // With Workstream unmapped its filter does not apply, so it hides nothing.
  const unmapped = listedTickets(tickets, { ...DEFAULT_FILTERS, workstream: "x" }, false)
  assert.equal(keepSelected(selected, unmapped), selected)
})

test("F9: the choice offers exactly the allowed pairs", () => {
  assert.deepEqual(
    PAIRS.map((p) => `${p.runner} ${p.route}`),
    ["Claude standard", "Claude deep", "Codex standard", "Codex deep", "Local pi", "Local swift"]
  )
})

function panel(over: Partial<Parameters<typeof BulkPanel>[0]> = {}) {
  const calls = { pair: [] as unknown[], confirm: 0 }
  const node = createElement(BulkPanel, {
    tickets: [ticket(1), ticket(2, { runner: "Codex", route: "deep" })],
    dropped: [],
    pair: null,
    writing: false,
    readOnly: false,
    onPair: (p) => calls.pair.push(p),
    onConfirm: () => calls.confirm++,
    onCancel: () => {},
    ...over,
  })
  const confirm = find(node, "button").at(-1)!
  return { node, calls, confirm, radios: find(node, "input"), html: renderToStaticMarkup(node) }
}

test("F9: the panel lists number, title and the pair a ticket already has", () => {
  const { html } = panel()
  for (const text of ["ENG-1", "Title 1", "ENG-2", "Title 2", "has Codex · deep"])
    assert.ok(html.includes(text), text)
  assert.equal(html.match(/has /g)?.length, 1)
})

test("F9: nothing is preselected, and confirming waits for a pair", () => {
  const empty = panel()
  assert.equal(empty.radios.length, 6)
  assert.ok(empty.radios.every((r) => r.props.type === "radio" && !r.props.checked))
  assert.equal(empty.confirm.props.disabled, true)
  empty.radios[2].props.onChange?.()
  assert.deepEqual(empty.calls.pair, [{ runner: "Codex", route: "standard" }])
  assert.equal(empty.calls.confirm, 0)

  const chosen = panel({ pair: PAIR })
  assert.equal(chosen.confirm.props.disabled, false)
  assert.ok(chosen.html.includes(">Authorize 2 tickets for Claude · standard</button>"))
  assert.equal(chosen.radios.filter((r) => r.props.checked).length, 1)
  chosen.confirm.props.onClick?.()
  assert.equal(chosen.calls.confirm, 1)
})

test("F9: Authorize selected needs two", () => {
  const button = (count: number) =>
    find(createElement(BulkBar, { count, disabled: false, onOpen: () => {} }), "button")[0]
  assert.equal(button(0).props.disabled, true)
  assert.equal(button(1).props.disabled, true)
  assert.equal(button(2).props.disabled, false)
})

test("F9: a ticket deselected while the panel is open is named", () => {
  assert.ok(panel({ dropped: [ticket(3)] }).html.includes("No longer selected: ENG-3"))
})

test("F10, F16: each ticket gets one update with all four properties, in turn", async () => {
  const tickets = [ticket(1), ticket(2), ticket(3)]
  const { store, writes } = fake(tickets)
  const report = await new BulkRun().start(tickets, PAIR, store)
  assert.deepEqual(writes.map((w) => w.id), ["p1", "p2", "p3"])
  for (const w of writes)
    assert.deepEqual(w.properties, {
      authorized: { type: "checkbox", checkbox: true },
      runner: { type: "select", select: { name: "Claude" } },
      route: { type: "select", select: { name: "standard" } },
      status: { type: "status", status: { name: "Ready for Agent" } },
    })
  assert.deepEqual(keys(report!.written), ["ENG-1", "ENG-2", "ENG-3"])
})

test("F10: each ticket is checked again, and one no longer eligible is skipped and named", async () => {
  const tickets = [ticket(1), ticket(2), ticket(3), ticket(4)]
  const block = fake(tickets)
  // Changes made elsewhere while the first write is under way.
  block.onWrite((id) => {
    if (id !== "p1") return
    block.change("p2", { authorized: true })
    block.screen.listed = block.screen.listed.filter((t) => t.id !== "p3")
  })
  const report = await new BulkRun().start(tickets, PAIR, block.store)
  assert.deepEqual(block.writes.map((w) => w.id), ["p1", "p4"])
  assert.deepEqual(keys(report!.skipped), ["ENG-2", "ENG-3"])
  const html = renderToStaticMarkup(createElement(BulkResult, { report: report!, onDismiss: () => {} }))
  assert.ok(html.includes("Skipped, no longer eligible or no longer listed: ENG-2, ENG-3."))
})

test("F10: a run stops when the rows stop being current", async () => {
  const tickets = [ticket(1), ticket(2), ticket(3)]
  const block = fake(tickets)
  block.onWrite(() => (block.screen.readOnly = true))
  const report = await new BulkRun().start(tickets, PAIR, block.store)
  assert.equal(block.writes.length, 1)
  assert.deepEqual(keys(report!.notStarted), ["ENG-2", "ENG-3"])
  assert.equal(report!.stopped, true)
})

test("F11: a failed write stops the run and says what was and was not authorized", async () => {
  const tickets = [ticket(1), ticket(2), ticket(3)]
  const block = fake(tickets, { p2: "No access" })
  const report = await new BulkRun().start(tickets, PAIR, block.store)
  assert.deepEqual(block.writes.map((w) => w.id), ["p1", "p2"])
  const html = renderToStaticMarkup(createElement(BulkResult, { report: report!, onDismiss: () => {} }))
  assert.ok(html.includes("Authorized: ENG-1."), html)
  assert.ok(html.includes("Not authorized: ENG-2, ENG-3."), html)
  assert.ok(html.includes("The write for ENG-2 failed: No access"), html)
})

test("F11: a write that throws is a failed write", async () => {
  const tickets = [ticket(1), ticket(2)]
  const block = fake(tickets)
  block.screen.pages.set("p1", { updateByKey: (async () => Promise.reject(new Error("gone"))) as never })
  const report = await new BulkRun().start(tickets, PAIR, block.store)
  assert.equal(report!.failed?.message, "gone")
  assert.equal(block.writes.length, 0)
})

test("F11: while writing, confirm is disabled and a second start writes nothing", async () => {
  const tickets = [ticket(1), ticket(2)]
  const block = fake(tickets)
  const run = new BulkRun()
  const first = run.start(tickets, PAIR, block.store)
  assert.deepEqual(run.state.writing, tickets)
  assert.equal(await run.start(tickets, PAIR, block.store), null)
  await first
  assert.equal(block.writes.length, 2)
  assert.equal(run.state.writing, null)
  const busy = panel({ pair: PAIR, writing: true })
  assert.equal(busy.confirm.props.disabled, true)
  assert.ok(busy.radios.every((r) => r.props.disabled))
})

test("F16: a pair the gate does not allow writes nothing", async () => {
  const block = fake([ticket(1)])
  const run = new BulkRun()
  await assert.rejects(run.start([ticket(1)], { runner: "Local", route: "deep" }, block.store), /not an allowed pair/)
  assert.equal(block.writes.length, 0)
  assert.equal(run.state.writing, null)
})
