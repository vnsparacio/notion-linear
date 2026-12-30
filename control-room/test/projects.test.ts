// The project picker's rules (specs/ENG-18, F24 to F35).
import assert from "node:assert/strict"
import { test } from "node:test"
import { openBlockers, type Ticket } from "../blocks/control-room/src/model.ts"
import { readProjectName, readTicket, REQUIRED } from "../blocks/control-room/src/notion.ts"
import {
  ALL,
  narrow,
  NONE,
  outsideNotice,
  picker,
  recall,
  remember,
  toggle,
  UNKNOWN,
} from "../blocks/control-room/src/projects.ts"
import { DEFAULT_FILTERS, filterOptions, groupByStatus, listedTickets } from "../blocks/control-room/src/tickets.ts"
import { waves, type Waves } from "../blocks/control-room/src/waves.ts"
import worker from "../src/index.ts"

function ticket(n: number, over: Partial<Ticket> = {}): Ticket {
  return {
    id: `page-${n}`,
    key: `ENG-${n}`,
    title: `Ticket ${n}`,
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
    project: "",
    ownerNote: "",
    updated: null,
    ...over,
  }
}

const names = new Map([
  ["beta", "Beta"],
  ["alpha", "Alpha"],
  ["idle", "Idle"], // a project with no ticket
])

// Fixture P, from Examples in the ENG-58 amendment.
const fixtureP = () => [
  ticket(101, { project: "alpha", workstream: "core" }),
  ticket(102, { project: "beta", workstream: "core" }),
  ticket(103, { project: "alpha", workstream: "docs", blockedBy: ["page-104"] }),
  ticket(104, { project: "beta", status: "In Review" }),
  ticket(105, { project: "beta", status: "In Progress", agentBlocked: true }),
  ticket(106, { status: "Triage" }),
]

const keys = (tickets: Ticket[]) => tickets.map((t) => t.key)
const pick = (over: Partial<Parameters<typeof picker>[0]> = {}) =>
  picker({ phase: "ready", projectMapped: true, tickets: fixtureP(), names, remembered: [], ...over })
const labels = (over: Partial<Parameters<typeof picker>[0]> = {}) => pick(over).entries.map((e) => e.label)

test("F24: All projects, then each project with a loaded ticket by name, then No project", () => {
  assert.deepEqual(labels(), ["All projects", "Alpha", "Beta", "No project"])
  assert.deepEqual(pick().choice, [])
  assert.equal(pick().notice, "")
})

test("F24: a project whose only ticket is closed is still offered", () => {
  const tickets = [ticket(1, { project: "idle", status: "Done" })]
  assert.deepEqual(labels({ tickets }), ["All projects", "Idle"])
})

test("F25: a ticket is under the name its project has now", () => {
  const renamed = new Map([...names, ["alpha", "Zeta"]])
  assert.deepEqual(labels({ names: renamed }), ["All projects", "Beta", "Zeta", "No project"])
  assert.deepEqual(keys(narrow(fixtureP(), ["alpha"], renamed)), ["ENG-101", "ENG-103"])
})

test("F25: a ticket reads the id its Project relation holds", () => {
  const read = (project: unknown) =>
    readTicket("page", {
      lastEditedTime: "2026-12-29T00:00:00.000Z",
      getPropertyByKey: ((key: string) => {
        if (key === "title") return { type: "title", title: [{ plainText: "t" }] }
        if (key === "status") return { type: "status", status: { name: "Backlog" } }
        return key === "project" ? project : undefined
      }) as never,
    })?.project
  assert.equal(read({ type: "relation", relation: [{ id: "alpha" }] }), "alpha")
  assert.equal(read({ type: "relation", relation: [] }), "")
  assert.equal(read(undefined), "")
  // Hidden from the viewer is not the same as having no project.
  assert.equal(read({ type: "relation", relation: null, restricted: true }), UNKNOWN)
})

test("F25: a project row reads its name, and a hidden name is no name", () => {
  const read = (name: unknown) => readProjectName({ getPropertyByKey: (() => name) as never })
  assert.equal(read({ type: "title", title: [{ plainText: "Al" }, { plainText: "pha" }] }), "Alpha")
  assert.equal(read({ type: "title", title: null, restricted: true }), null)
  assert.equal(read(null), null)
})

type Declared = {
  key: string
  config: { manifest: { grants: unknown; dataSources: Record<string, { properties: Record<string, { type: string }> }> } }
}
const declared = (key: string) =>
  (worker.manifest.capabilities as unknown as Declared[]).find((c) => c.key === key)!.config.manifest

test("F25: the only new grant is page.read on projects, and the header's are unchanged", () => {
  assert.deepEqual(declared("controlRoom").grants, [
    { action: "page.read", resource: "data_source:tickets" },
    { action: "page.update", resource: "data_source:tickets" },
    { action: "page.read", resource: "data_source:projects" },
    { action: "network.fetch", resource: "https://github.com" },
  ])
  const { projects, tickets } = declared("controlRoom").dataSources
  assert.deepEqual(Object.entries(projects.properties).map(([k, p]) => [k, p.type]), [["name", "title"]])
  assert.equal(tickets.properties.project.type, "relation")
  assert.deepEqual(declared("ticketHeader").grants, [
    { action: "page.read", resource: "data_source:tickets" },
    { action: "network.fetch", resource: "https://github.com" },
  ])
  assert.deepEqual(Object.keys(declared("ticketHeader").dataSources), ["tickets"])
})

test("F26: Alpha narrows the groups and the choices, and blockers are still read from every ticket", () => {
  const all = fixtureP().map((t) => (t.key === "ENG-102" ? { ...t, workstream: "beta-only" } : t))
  const alpha = narrow(all, ["alpha"], names)
  const groups = groupByStatus(listedTickets(alpha, DEFAULT_FILTERS, true))
  assert.deepEqual(groups.map((g) => [g.status, keys(g.tickets)]), [["Backlog", ["ENG-101", "ENG-103"]]])

  const docs = { ...DEFAULT_FILTERS, workstream: "docs" }
  assert.deepEqual(keys(listedTickets(alpha, docs, true)), ["ENG-103"])
  const byId = new Map(all.map((t) => [t.id, t]))
  assert.deepEqual(openBlockers(alpha[1], byId).map((b) => b.ticket?.key), ["ENG-104"])

  assert.deepEqual(filterOptions(alpha, DEFAULT_FILTERS).workstream, ["core", "docs"])
  assert.deepEqual(filterOptions(alpha, { ...DEFAULT_FILTERS, workstream: "beta-only" }).workstream, ["beta-only", "core", "docs"])
})

const placed = (w: Waves) => {
  const of = (cards: Waves["now"]) => cards.map((c) => c.ticket.key)
  return { started: of(w.started), now: of(w.now), next: of(w.next), later: of(w.later) }
}
const cards = (w: Waves) => [...w.started, ...w.now, ...w.next, ...w.later]
const warned = (w: Waves) =>
  Object.fromEntries(cards(w).filter((c) => c.warning).map((c) => [c.ticket.key, c.warning]))

test("F27: a ticket is placed by every loaded ticket, then the wave is narrowed", () => {
  const all = fixtureP()
  const w = waves(all, narrow(all, ["alpha"], names))
  assert.deepEqual(placed(w), { started: [], now: ["ENG-101"], next: ["ENG-103"], later: [] })
  assert.deepEqual(w.next[0].blockers.map((b) => b.ticket?.key), ["ENG-104"])
  assert.deepEqual(w.next[0].marks, [])
})

test("F28: width counts shown tickets, depth the longest chain that ends at one", () => {
  const all = fixtureP()
  const size = (w: Waves) => [w.width, w.depth]
  assert.deepEqual(size(waves(all)), [2, 2])
  assert.deepEqual(size(waves(all, narrow(all, ["alpha"], names))), [1, 2])
  // Beta's own chains are one long; ENG-103 waits on Beta, not the reverse.
  assert.deepEqual(size(waves(all, narrow(all, ["beta"], names))), [1, 1])
})

test("F29: only tickets of one project warn each other, under All projects too", () => {
  assert.deepEqual(warned(waves(fixtureP())), {})
  const moved = fixtureP().map((t) => (t.key === "ENG-102" ? { ...t, project: "alpha" } : t))
  assert.deepEqual(warned(waves(moved)), {
    "ENG-101": "Same workstream as ENG-102",
    "ENG-102": "Same workstream as ENG-101",
  })
})

/** A browser store that keeps what it is given. */
function store() {
  const kept = new Map<string, string>()
  return { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v) }
}

test("F31: the chosen project is chosen again after a reload", () => {
  const browser = store()
  assert.deepEqual(recall(() => browser), [])
  assert.equal(remember(() => browser, ["alpha"]), true)
  assert.deepEqual(pick({ remembered: recall(() => browser) }).choice, ["alpha"])
})

test("F32: No project lists the tickets without one, and goes when there is none", () => {
  assert.deepEqual(keys(narrow(fixtureP(), [NONE], names)), ["ENG-106"])
  const tickets = fixtureP().map((t) => ({ ...t, project: t.project || "alpha" }))
  assert.deepEqual(labels({ tickets, remembered: [NONE] }), ["All projects", "Alpha", "Beta"])
  assert.deepEqual(pick({ tickets, remembered: [NONE] }).choice, [])
})

const CONNECT = "Connect Projects in Data access to choose a project."

test("F33: without the project rows there is no picker, every ticket, and one line", () => {
  for (const phase of ["not_bound", "unmapped", "unavailable", "error"] as const) {
    const state = pick({ phase, names: new Map(), remembered: ["alpha"] })
    assert.deepEqual(state, { notice: CONNECT, entries: [], choice: [] }, phase)
    assert.equal(narrow(fixtureP(), state.choice, new Map()).length, 6)
  }
  assert.deepEqual(pick({ phase: "loading", remembered: ["alpha"] }), { notice: "", entries: [], choice: [] })
})

test("F34: with Project unmapped there is no picker, every ticket, and its own line", () => {
  const tickets = fixtureP().map((t) => ({ ...t, project: "" }))
  assert.deepEqual(pick({ projectMapped: false, tickets, remembered: ["alpha"] }), {
    notice: "Map Project in Data access to choose a project.",
    entries: [],
    choice: [],
  })
  assert.ok(!("project" in REQUIRED))
})

test("F35: tickets of a project the viewer cannot read are under Unknown project", () => {
  const tickets = [...fixtureP(), ticket(107, { project: "hidden" }), ticket(108, { project: UNKNOWN })]
  assert.deepEqual(labels({ tickets }), ["All projects", "Alpha", "Beta", "Unknown project", "No project"])
  assert.deepEqual(keys(narrow(tickets, [UNKNOWN], names)), ["ENG-107", "ENG-108"])
  assert.equal(narrow(tickets, [], names).length, 8)
})

test("F35: a remembered project with no loaded ticket shows All projects", () => {
  assert.deepEqual(pick({ remembered: ["idle"] }).choice, [])
  assert.deepEqual(pick({ remembered: ["gone"] }).choice, [])
})

test("F35: a remembered project is not given up before the tickets have loaded", () => {
  const browser = store()
  remember(() => browser, ["alpha"])
  assert.deepEqual(pick({ tickets: [], remembered: recall(() => browser) }).choice, [])
  assert.deepEqual(pick({ remembered: recall(() => browser) }).choice, ["alpha"])
})

test("F35: storage that throws, or is not there, remembers nothing and raises nothing", () => {
  const blocked = () => {
    throw new Error("The operation is insecure.")
  }
  const full = () => ({ getItem: blocked, setItem: blocked })
  for (const storage of [blocked, full, () => null]) {
    assert.deepEqual(recall(storage), [])
    assert.equal(remember(storage, ["alpha"]), false)
  }
})

test("F52 (specs/ENG-15): the notice counts hidden Needs you rows, not hidden tickets", () => {
  const all = [...fixtureP(), ticket(107, { project: "beta", status: "Done" })]
  const under = (choice: string[]) => outsideNotice(all, narrow(all, choice, names), choice.length)
  assert.equal(under([]), "")
  assert.equal(under(["alpha"]), "4 more need you outside this project.")
  assert.equal(outsideNotice(all.slice(0, 2), all.slice(0, 1), 1), "1 more needs you outside this project.")
  // F57: with several chosen, the line says so.
  assert.equal(under(["alpha", "beta"]), "1 more needs you outside these projects.")
  assert.equal(under(["alpha", NONE]), "3 more need you outside these projects.")
  assert.equal(under(["alpha", "beta", NONE]), "")
})

test("F54: the tickets of every chosen entry are listed, in their own order", () => {
  assert.deepEqual(keys(narrow(fixtureP(), ["beta", "alpha"], names)), ["ENG-101", "ENG-102", "ENG-103", "ENG-104", "ENG-105"])
  assert.deepEqual(keys(narrow(fixtureP(), [NONE, "alpha"], names)), ["ENG-101", "ENG-103", "ENG-106"])
  const tickets = [...fixtureP(), ticket(107, { project: "hidden" })]
  assert.deepEqual(keys(narrow(tickets, [UNKNOWN, NONE], names)), ["ENG-106", "ENG-107"])
})

test("F54: two projects on Waves are measured together", () => {
  const all = [...fixtureP(), ticket(107, { project: "gamma" })]
  const w = waves(all, narrow(all, ["alpha", "beta"], new Map([...names, ["gamma", "Gamma"]])))
  assert.deepEqual([w.width, w.depth], [2, 2])
})

test("F55: a tick adds or takes away one entry, and All projects takes away every one", () => {
  assert.deepEqual(toggle([], "alpha"), ["alpha"])
  assert.deepEqual(toggle(["alpha"], NONE), ["alpha", NONE])
  assert.deepEqual(toggle(["alpha", "beta"], "alpha"), ["beta"])
  assert.deepEqual(toggle(["alpha"], "alpha"), [])
  assert.deepEqual(toggle(["alpha", "beta"], ALL), [])
  assert.deepEqual(toggle([], ALL), [])
})

test("F56: a remembered project that is not offered is left out, and the others hold", () => {
  assert.deepEqual(pick({ remembered: ["alpha", "gone", NONE] }).choice, ["alpha", NONE])
  assert.deepEqual(pick({ remembered: ["alpha", "alpha"] }).choice, ["alpha"])
})

test("F56: several choices are kept, and one kept by the single picker is still read", () => {
  const browser = store()
  remember(() => browser, ["alpha", NONE])
  assert.deepEqual(recall(() => browser), ["alpha", NONE])
  remember(() => browser, [])
  assert.deepEqual(recall(() => browser), [])
  const kept = (value: string) => recall(() => ({ getItem: () => value, setItem() {} }))
  assert.deepEqual(kept("alpha"), ["alpha"])
  assert.deepEqual(kept("none"), [NONE])
  assert.deepEqual(kept("all"), [])
  // Not a list of ids: nothing is chosen, and nothing is raised.
  for (const value of ["", "[", "{}", "[1, null]", '["all"]']) assert.deepEqual(pick({ remembered: kept(value) }).choice, [], value)
})
