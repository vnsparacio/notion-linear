// The Tickets tab (specs/ENG-18, F1 to F5, F22, F23).
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { test } from "node:test"
import { createElement, type ReactElement, type ReactNode } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import type { Ticket } from "../blocks/control-room/src/model.ts"
import { TabbedView } from "../blocks/control-room/src/Tabs.tsx"
import {
  DEFAULT_FILTERS,
  filterOptions,
  filterTickets,
  groupByStatus,
  type Filters,
} from "../blocks/control-room/src/tickets.ts"
import { FilterBar, TicketList } from "../blocks/control-room/src/TicketsView.tsx"

const ORDER = [
  "Merging",
  "In Review",
  "Rework",
  "In Progress",
  "Ready for Agent",
  "Backlog",
  "Triage",
  "Watch",
  "Done",
  "Canceled",
  "Duplicate",
]
const NOW = Date.parse("2026-12-29T12:00:00.000Z")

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
    updated: "2026-12-27T12:00:00.000Z",
    ...over,
  }
}

// Fixture T: every status, each priority and none, two workstreams and none,
// two runners.
const T: Ticket[] = [
  ...ORDER.map((status, i) =>
    ticket(i + 1, {
      status,
      priority: ["Urgent", "High", "Medium", "Low", ""][i % 5],
      workstream: ["control-room", "foundation", ""][i % 3],
      runner: ["Claude", "Codex"][i % 2],
    })
  ),
]

const keys = (tickets: Ticket[]) => tickets.map((t) => t.key)
const shown = (over: Partial<Filters>, tickets = T) =>
  filterTickets(tickets, { ...DEFAULT_FILTERS, ...over })

function list(tickets: Ticket[], filters: Partial<Filters> = {}) {
  return renderToStaticMarkup(
    createElement(TicketList, {
      tickets,
      filters: { ...DEFAULT_FILTERS, ...filters },
      workstreamMapped: true,
      now: NOW,
      onPeek: () => {},
    })
  )
}

/** The heading of each group, as "status count". */
const headings = (html: string) =>
  [...html.matchAll(/<h3[^>]*>([^<]*)<span class="count">(\d+)<\/span><\/h3>/g)].map(
    (m) => `${m[1].trim()} ${m[2]}`
  )

test("F1: one group per status that has a ticket, in order, unknown statuses last", () => {
  const extra = [ticket(20, { status: "Parked" }), ticket(21)]
  const groups = groupByStatus([...extra, ...[...T].reverse()])
  assert.deepEqual(groups.map((g) => g.status), [...ORDER, "Parked"])
  assert.equal(groups.find((g) => g.status === "Backlog")?.tickets.length, 2)
  // Empty groups are hidden.
  assert.deepEqual(groupByStatus([ticket(1, { status: "Watch" })]).map((g) => g.status), ["Watch"])
  assert.deepEqual(
    headings(list(T, { show: "all" })),
    ORDER.map((s) => `${s} 1`)
  )
})

test("F2: open groups by priority then number, closed groups last edited first", () => {
  const mixed = [
    ticket(9),
    ticket(8, { priority: "Low" }),
    ticket(7, { priority: "Medium" }),
    ticket(6, { priority: "High" }),
    ticket(5, { priority: "Urgent" }),
    ticket(4, { priority: "High" }),
    ticket(2),
    ticket(3, { key: "" }),
  ]
  assert.deepEqual(keys(groupByStatus(mixed)[0].tickets), [
    "ENG-5", "ENG-4", "ENG-6", "ENG-7", "ENG-8", "ENG-2", "ENG-9", "",
  ])
  for (const status of ["Done", "Canceled", "Duplicate"]) {
    const closed = [
      ticket(1, { status, priority: "Urgent", updated: "2026-12-01T00:00:00.000Z" }),
      ticket(2, { status, updated: null }),
      ticket(3, { status, priority: "Low", updated: "2026-12-20T00:00:00.000Z" }),
    ]
    assert.deepEqual(keys(groupByStatus(closed)[0].tickets), ["ENG-3", "ENG-1", "ENG-2"])
  }
})

test("F3: a row shows number, title, priority, workstream, open blockers, blocked and age", () => {
  const full = ticket(30, {
    priority: "High",
    workstream: "control-room",
    blockedBy: ["p31", "p32", "gone"],
    agentBlocked: true,
    runner: "Claude",
    route: "deep",
    risk: "High",
    source: "Human",
    agentStatus: "claude: stuck",
    pr: "https://example.com/pr/1",
    attempts: 2,
  })
  const blockers = [
    ticket(31, { status: "In Review" }),
    ticket(32, { status: "Done" }),
  ]
  const rowOf = (html: string, key: string) =>
    (html.match(/<li class="row">.*?<\/li>/g) ?? []).find((r) => r.includes(`>${key}<`)) ?? ""
  const text = (row: string) => [...row.matchAll(/>([^<>]+)</g)].map((m) => m[1])

  const html = list([full, ...blockers, ticket(33, { updated: null })])
  assert.deepEqual(text(rowOf(html, "ENG-30")), [
    "ENG-30",
    "Title 30",
    "high",
    "control-room",
    "after ENG-31, unknown",
    "blocked",
    "2d",
  ])
  // Nothing absent shows anything, not even an empty element.
  assert.deepEqual(text(rowOf(html, "ENG-33")), ["ENG-33", "Title 33"])
  assert.equal((rowOf(html, "ENG-33").match(/<span/g) ?? []).length, 1)
})

test("F3: a blocker list too long to read adds an unknown blocker", () => {
  const long = ticket(1, { blockedByTruncated: true })
  assert.ok(list([long]).includes(">after unknown<"))
})

test("F3: the title opens a side peek and nothing in the list writes", () => {
  const peeked: string[] = []
  const tickets = [ticket(1)]
  const tree = TicketList({
    tickets,
    filters: DEFAULT_FILTERS,
    workstreamMapped: true,
    now: NOW,
    onPeek: (t) => peeked.push(t.id),
  })
  const buttons = find(tree, "button")
  assert.equal(buttons.length, 1)
  ;(buttons[0].props as { onClick(): void }).onClick()
  assert.deepEqual(peeked, ["p1"])
  const source = readFileSync(
    new URL("../blocks/control-room/src/TicketsView.tsx", import.meta.url),
    "utf8"
  )
  assert.ok(source.includes('openPage(page, { mode: "side_peek" })'))
  assert.ok(!/updateByKey|gateWrite|gateProperties|statusProperty/.test(source))
})

test("F4: Show is Open at first, and the other filters are Any", () => {
  assert.deepEqual(DEFAULT_FILTERS, { show: "open", workstream: null, priority: null, runner: null })
  assert.deepEqual(
    headings(list(T)).map((h) => h.replace(/ \d+$/, "")),
    ORDER.slice(0, 8)
  )
  assert.equal(shown({ show: "all" }).length, T.length)
})

type Props = { children?: ReactNode; value?: string; onChange?: (e: unknown) => void }

function find(node: ReactNode, type: string): ReactElement<Props>[] {
  if (Array.isArray(node)) return node.flatMap((n) => find(n, type))
  if (!node || typeof node !== "object" || !("props" in node)) return []
  const element = node as ReactElement<Props>
  if (typeof element.type === "function")
    return find((element.type as (p: Props) => ReactNode)(element.props), type)
  return [...(element.type === type ? [element] : []), ...find(element.props.children, type)]
}

function bar(tickets: Ticket[], filters: Filters = DEFAULT_FILTERS, workstreamMapped = true) {
  const changes: Filters[] = []
  const tree = FilterBar({ tickets, filters, workstreamMapped, onFilters: (f) => changes.push(f) })
  const selects = find(tree, "select")
  const options = (i: number) =>
    find(selects[i], "option").map((o) => ({
      value: o.props.value as string,
      label: String(o.props.children),
    }))
  const choose = (i: number, label: string) => {
    const option = options(i).find((o) => o.label === label)
    assert.ok(option, label)
    ;(selects[i].props.onChange as (e: unknown) => void)({ target: { value: option.value } })
    return changes[changes.length - 1]
  }
  return { selects, options, choose }
}

test("F4, F5: the four filters offer their values and report the choice", () => {
  const { selects, options, choose } = bar(T)
  assert.equal(selects.length, 4)
  const labels = (i: number) => options(i).map((o) => o.label)
  assert.deepEqual(labels(0), ["Open", "All"])
  assert.deepEqual(labels(1), ["Any", "control-room", "foundation", "None"])
  assert.deepEqual(labels(2), ["Any", "Urgent", "High", "Medium", "Low", "None"])
  assert.deepEqual(labels(3), ["Any", "Claude", "Codex", "Local", "None"])
  assert.equal(choose(0, "All").show, "all")
  assert.equal(choose(1, "control-room").workstream, "control-room")
  assert.equal(choose(2, "None").priority, "")
  assert.equal(choose(3, "Codex").runner, "Codex")
  const set = bar(T, { ...DEFAULT_FILTERS, priority: "" })
  assert.equal(
    set.options(2).find((o) => o.value === set.selects[2].props.value)?.label,
    "None"
  )
  assert.equal(choose(3, "Any").runner, null)
})

test("F5: a ticket must match every filter, and None means no value", () => {
  const some = [
    ticket(1, { workstream: "control-room", priority: "High" }),
    ticket(2, { workstream: "control-room", priority: "Low" }),
    ticket(3, { workstream: "foundation", priority: "High" }),
    ticket(4),
  ]
  const both = { workstream: "control-room", priority: "High" }
  assert.deepEqual(keys(shown(both, some)), ["ENG-1"])
  assert.deepEqual(headings(list(some, both)), ["Backlog 1"])
  for (const key of ["workstream", "priority", "runner"] as const) {
    const none = shown({ [key]: "" }, some)
    assert.ok(none.includes(some[3]))
    assert.ok(none.every((t) => t[key] === ""))
  }
})

test("F5: a chosen value stays offered when its last ticket changes", () => {
  const options = filterOptions([ticket(1)], { ...DEFAULT_FILTERS, workstream: "control-room" })
  assert.deepEqual(options.workstream, ["control-room"])
})

test("F5: with Workstream unmapped there is no workstream filter and none applies", () => {
  const { selects } = bar(T, DEFAULT_FILTERS, false)
  assert.equal(selects.length, 3)
  const html = renderToStaticMarkup(
    createElement(TicketList, {
      tickets: [ticket(1)],
      filters: { ...DEFAULT_FILTERS, workstream: "foundation" },
      workstreamMapped: false,
      now: NOW,
      onPeek: () => {},
    })
  )
  assert.deepEqual(headings(html), ["Backlog 1"])
})

test("F22: no match and no tickets each say so", () => {
  const none = list(T, { workstream: "control-room", priority: "Low", runner: "Local" })
  assert.ok(none.includes("No ticket matches these filters."))
  assert.ok(!none.includes("No tickets."))
  const empty = list([])
  assert.ok(empty.includes("No tickets."))
  assert.ok(!empty.includes("No ticket matches"))
  // Only closed tickets, with Show at Open: there are tickets, none match.
  assert.ok(list([ticket(1, { status: "Done" })]).includes("No ticket matches these filters."))
})

test("F23: neither live query, tickets or projects, has a filter", () => {
  const app = readFileSync(new URL("../blocks/control-room/src/App.tsx", import.meta.url), "utf8")
  assert.equal(app.match(/createQuery\(/g)?.length, 2)
  assert.equal(app.match(/createQuery\(\)/g)?.length, 2)
  assert.ok(app.includes("const query = source.createQuery()"))
})

test("F1: the Tickets panel holds the list once there are rows", () => {
  const html = (ready: boolean) =>
    renderToStaticMarkup(
      createElement(TabbedView, {
        tab: "Tickets",
        onSelect: () => {},
        now: null,
        tickets: createElement("p", null, "the ticket list"),
        ready,
        workstreamMapped: true,
      })
    )
  assert.ok(html(true).includes("the ticket list"))
  assert.ok(!html(false).includes("the ticket list"))
})
