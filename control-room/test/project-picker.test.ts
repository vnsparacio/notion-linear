// The project picker on screen (specs/ENG-18, F24 to F35): the whole block below
// the data loading, mounted on Fixture P. Its rules alone are in
// projects.test.ts. Every write goes to a fake page: no test touches Notion.
import assert from "node:assert/strict"
import { afterEach, test } from "node:test"
import { container, find, props, setStorage, type Node } from "./dom.ts"
import { act, createElement } from "react"
import { createRoot } from "react-dom/client"
import { oneRun } from "../blocks/control-room/src/bulk.ts"
import type { Load } from "../blocks/control-room/src/load.ts"
import type { Ticket } from "../blocks/control-room/src/model.ts"
import type { Names } from "../blocks/control-room/src/projects.ts"
import { TABS, type Tab } from "../blocks/control-room/src/Tabs.tsx"
import { Views } from "../blocks/control-room/src/Views.tsx"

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

// Fixture P, from Examples in the ENG-58 amendment.
const fixtureP = () => [
  ticket(101, { project: "alpha", workstream: "core" }),
  ticket(102, { project: "beta", workstream: "core" }),
  ticket(103, { project: "alpha", workstream: "docs", blockedBy: ["page-104"] }),
  ticket(104, { project: "beta", status: "In Review" }),
  ticket(105, { project: "beta", status: "In Progress", agentBlocked: true }),
  ticket(106, { status: "Triage" }),
]
const ready = (rows: [string, string][] = [["beta", "Beta"], ["alpha", "Alpha"], ["idle", "Idle"]]): Load<Names> => ({
  phase: "ready",
  rows: new Map(rows),
})

/** A browser store that keeps what it is given. */
function browser(kept = new Map<string, string>()) {
  return { kept, getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v) }
}

const unmounts: (() => Promise<void>)[] = []
afterEach(async () => {
  for (const unmount of unmounts.splice(0)) await unmount()
  setStorage(null)
})

type Over = { tickets?: Ticket[]; projects?: Load<Names>; projectMapped?: boolean; readOnly?: boolean }

/** Mounts the block, as one load of the page would. */
async function open(first: Over = {}) {
  const root = container()
  const react = createRoot(root as never)
  let now = { tickets: fixtureP(), projects: ready(), projectMapped: true, readOnly: false, ...first }
  let tab: Tab = "Now"
  const writes: string[] = []
  /** Holds each write until it is released, when a test sets it. */
  let gate: Promise<void> | null = null
  const draw = () =>
    act(async () => {
      const pages = new Map(
        now.tickets.map((t) => [
          t.id,
          {
            updateByKey: async () => {
              writes.push(t.key)
              await gate
              return { status: "success" }
            },
          } as never,
        ])
      )
      react.render(
        createElement(Views, {
          loaded: { tickets: now.tickets, pages, projectMapped: now.projectMapped, workstreamMapped: true, ownerNoteMapped: true },
          readOnly: now.readOnly,
          projects: now.projects,
          tab,
          onSelect: (next: Tab) => void ((tab = next), draw()),
        })
      )
    })
  await draw()

  const panel = (name: Tab) => find(root, (n) => n.attributes.id === `panel-${name}` || (n as { id?: string }).id === `panel-${name}`)[0]
  const button = (label: RegExp, within: Node = root) =>
    find(within, (n) => n.nodeName === "BUTTON" && label.test(n.textContent))[0]
  const labelled = (label: string, within: Node = root) => {
    const found = find(within, (n) => n.nodeName === "LABEL" && n.firstChild?.nodeValue === label)
    assert.ok(found.length <= 1, `${found.length} selects labelled ${label}`)
    return found[0] && find(found[0], (n) => n.nodeName === "SELECT")[0]
  }
  const picker = () => labelled("Project")
  const entries = () => picker()?.options.map((o) => o.textContent)
  const chosen = () => picker()?.options.find((o) => o.selected)?.textContent
  const select = async (node: Node, label: string) => {
    const option = node.options.find((o) => o.textContent === label)
    assert.ok(option, `no entry ${label}`)
    const { value } = props(option) as unknown as { value: string }
    await act(async () => props(node).onChange!({ target: { value } }))
  }
  const click = (node: Node | undefined, label: string) => {
    assert.ok(node, `no button ${label}`)
    assert.ok(!props(node).disabled, `${label} is disabled`)
    return act(async () => props(node).onClick!())
  }
  const box = (key: string) =>
    find(panel("Tickets"), (n) => n.nodeName === "INPUT" && n.attributes["aria-label"] === `Select ${key}`)[0]
  return {
    root,
    panel,
    picker,
    entries,
    chosen,
    writes,
    labelled,
    select,
    text: (name: Tab) => panel(name).textContent,
    /** The tickets a tab names as rows or cards. */
    listed: (name: Tab) =>
      find(panel(name), (n) => (n.attributes.class ?? (n as { className?: string }).className) === "key").map((n) => n.textContent).sort(),
    choose: (label: string) => select(picker(), label),
    toTab: (name: Tab) => click(button(new RegExp(`^${name}$`)), name),
    update: (over: Over) => {
      now = { ...now, ...over }
      return draw()
    },
    tick: (key: string) => {
      const node = box(key)
      assert.ok(node, `no checkbox for ${key}`)
      return act(async () => props(node).onChange!({}))
    },
    ticked: () => fixtureP().map((t) => t.key).filter((key) => (box(key) ? (props(box(key)) as { checked?: boolean }).checked : false)),
    press: (label: RegExp) => click(button(label, panel("Tickets")), String(label)),
    /** Picks the first pair in the open panel. */
    pair: () => {
      const radio = find(panel("Tickets"), (n) => n.nodeName === "INPUT" && (n as { type?: string }).type === "radio")[0]
      return act(async () => props(radio).onChange!({}))
    },
    hold: () => {
      let release = () => {}
      gate = new Promise((resolve) => (release = resolve))
      return release
    },
    close: () => act(async () => react.unmount()),
  }
}

type Block = Awaited<ReturnType<typeof open>>
async function mount(over?: Over): Promise<Block> {
  const block = await open(over)
  let shut = false
  const close = async () => {
    if (!shut) await block.close()
    shut = true
  }
  unmounts.push(close)
  return { ...block, close }
}

/** Waits for something to become true, for as long as a slow machine needs. */
async function until(what: string, holds: () => boolean) {
  const end = Date.now() + 10_000
  while (!holds()) {
    assert.ok(Date.now() < end, `still not: ${what}`)
    await act(async () => void (await new Promise((resolve) => setTimeout(resolve, 1))))
  }
}
const runEnds = () => until("the run has ended", () => !oneRun.held)

const EVERY = ["ENG-101", "ENG-102", "ENG-103", "ENG-104", "ENG-105", "ENG-106"]

test("F24: one picker above the tab bar, with the same choice on every tab, that writes nothing", async () => {
  const block = await mount()
  assert.deepEqual(block.entries(), ["All projects", "Alpha", "Beta", "No project"])
  assert.equal(block.chosen(), "All projects")
  const order = find(block.root, (n) => n === block.picker() || n.attributes.role === "tablist" || (n as { role?: string }).role === "tablist")
  assert.equal(order[0], block.picker())
  assert.equal(order.length, 2)

  await block.choose("Alpha")
  for (const tab of [...TABS, "Now"] as Tab[]) {
    await block.toTab(tab)
    assert.equal(block.chosen(), "Alpha", tab)
  }
  assert.deepEqual(block.writes, [])
})

test("F25: a renamed project shows its new name with the page still open, and stays chosen", async () => {
  const block = await mount()
  await block.choose("Alpha")
  await block.update({ projects: ready([["beta", "Beta"], ["alpha", "Zeta"]]) })
  assert.deepEqual(block.entries(), ["All projects", "Beta", "Zeta", "No project"])
  assert.equal(block.chosen(), "Zeta")
  assert.deepEqual(block.listed("Tickets"), ["ENG-101", "ENG-103"])
})

test("F26: Alpha on Tickets, then Workstream docs; the blocker in Beta is still named", async () => {
  const block = await mount()
  await block.choose("Alpha")
  const tickets = block.panel("Tickets")
  assert.match(block.text("Tickets"), /Backlog2/)
  assert.deepEqual(block.listed("Tickets"), ["ENG-101", "ENG-103"])
  assert.match(block.text("Tickets"), /after ENG-104/)
  assert.doesNotMatch(block.text("Tickets"), /unknown/)

  await block.select(block.labelled("Workstream", tickets), "docs")
  assert.deepEqual(block.listed("Tickets"), ["ENG-103"])
  assert.match(block.text("Tickets"), /after ENG-104/)
})

test("F26: the filters' choices come from the project's tickets, and a chosen one stays offered", async () => {
  const tickets = fixtureP().map((t) => (t.key === "ENG-102" ? { ...t, workstream: "beta-only", runner: "Other" } : t))
  const block = await mount({ tickets })
  const offered = (label: string) => block.labelled(label, block.panel("Tickets")).options.map((o) => o.textContent)
  assert.ok(offered("Runner").includes("Other"))
  await block.choose("Alpha")
  assert.deepEqual(offered("Workstream"), ["Any", "core", "docs", "None"])
  assert.ok(!offered("Runner").includes("Other"))

  await block.choose("All projects")
  await block.select(block.labelled("Workstream", block.panel("Tickets")), "beta-only")
  await block.choose("Alpha")
  assert.deepEqual(offered("Workstream"), ["Any", "beta-only", "core", "docs", "None"])
  assert.match(block.text("Tickets"), /No ticket matches these filters\./)
})

const wave = (block: Block, title: string) =>
  find(block.panel("Waves"), (n) => n.nodeName === "SECTION" && n.attributes["aria-label"] === title)[0].textContent

test("F27, F28: Alpha on Waves: placed and measured with every ticket, then narrowed", async () => {
  const block = await mount()
  assert.match(block.text("Waves"), /Width 2 · Depth 2/)
  await block.choose("Alpha")
  assert.match(block.text("Waves"), /Width 1 · Depth 2/)
  assert.equal(wave(block, "Started"), "StartedNone.")
  assert.match(wave(block, "Can start now"), /ENG-101/)
  assert.doesNotMatch(wave(block, "Can start now"), /ENG-103/)
  assert.match(wave(block, "After one merge"), /ENG-103.*after ENG-104/)
  assert.deepEqual(block.listed("Waves"), ["ENG-101", "ENG-103"])
})

test("F29: tickets of two projects do not warn each other, with Projects not connected too", async () => {
  const moved = fixtureP().map((t) => (t.key === "ENG-102" ? { ...t, project: "alpha" } : t))
  for (const projects of [ready(), { phase: "not_bound" }] as Load<Names>[]) {
    const block = await mount({ projects })
    assert.doesNotMatch(block.text("Waves"), /Same workstream/)
    await block.update({ tickets: moved })
    assert.match(block.text("Waves"), /Same workstream as ENG-102/)
    assert.match(block.text("Waves"), /Same workstream as ENG-101/)
  }
})

test("F30: a ticket the picker hides is unticked, and stays so back on All projects", async () => {
  const block = await mount()
  await block.toTab("Tickets")
  await block.tick("ENG-101")
  await block.tick("ENG-102")
  assert.deepEqual(block.ticked(), ["ENG-101", "ENG-102"])
  await block.choose("Alpha")
  assert.deepEqual(block.ticked(), ["ENG-101"])
  await block.choose("All projects")
  assert.deepEqual(block.ticked(), ["ENG-101"])
})

/** Opens the panel for two tickets of two projects and confirms. */
async function authorizeBoth(block: Block) {
  await block.toTab("Tickets")
  await block.tick("ENG-101")
  await block.tick("ENG-102")
  await block.press(/^Authorize selected$/)
  await block.pair()
  await block.press(/^Authorize 2 tickets for/)
}

test("F30: under All projects two projects' tickets are authorized together, and the result stays", async () => {
  const block = await mount()
  await authorizeBoth(block)
  await runEnds()
  assert.deepEqual(block.writes, ["ENG-101", "ENG-102"])
  const result = "Authorized: ENG-101, ENG-102."
  assert.ok(block.text("Tickets").includes(result))
  for (const label of ["Alpha", "Beta", "No project", "All projects"]) {
    await block.choose(label)
    assert.ok(block.text("Tickets").includes(result), label)
  }
})

test("F30: during a write the picker is disabled, and enabled again after it", async () => {
  const block = await mount()
  const release = block.hold()
  await authorizeBoth(block)
  await until("the first write is under way", () => block.writes.length === 1)
  assert.equal(props(block.picker()).disabled, true)
  // A change that still reaches the handler does nothing.
  await block.choose("Alpha")
  assert.equal(block.chosen(), "All projects")
  release()
  await runEnds()
  assert.deepEqual(block.writes, ["ENG-101", "ENG-102"])
  assert.ok(!props(block.picker()).disabled)
})

test("F30: project rows that arrive during a write do not narrow the run", async () => {
  setStorage(browser(new Map([["control-room.project", "alpha"]])))
  const block = await mount({ projects: { phase: "loading" } })
  const release = block.hold()
  await authorizeBoth(block)
  await until("the first write is under way", () => block.writes.length === 1)
  await block.update({ projects: ready() })
  release()
  await runEnds()
  assert.deepEqual(block.writes, ["ENG-101", "ENG-102"])
  assert.equal(block.chosen(), "Alpha")
})

test("F31: the project is chosen again after a reload, from this browser only", async () => {
  const storage = browser()
  setStorage(storage)
  const before = await mount()
  await before.choose("Alpha")
  await before.close()
  assert.equal(storage.kept.size, 1)
  const after = await mount()
  assert.equal(after.chosen(), "Alpha")
  assert.deepEqual(after.listed("Tickets"), ["ENG-101", "ENG-103"])
  assert.deepEqual([...before.writes, ...after.writes], [])
  // All projects is a choice too, and replaces the one kept.
  await after.choose("All projects")
  await after.close()
  assert.equal((await mount()).chosen(), "All projects")
})

test("F32: No project lists ENG-106 alone, and gives way when every ticket has a project", async () => {
  const block = await mount()
  await block.choose("No project")
  assert.deepEqual(block.listed("Tickets"), ["ENG-106"])
  await block.update({ tickets: fixtureP().map((t) => ({ ...t, project: t.project || "alpha" })) })
  assert.deepEqual(block.entries(), ["All projects", "Alpha", "Beta"])
  assert.equal(block.chosen(), "All projects")
  assert.deepEqual(block.listed("Tickets"), EVERY)
})

const CONNECT = "Connect Projects in Data access to choose a project."
const MAP = "Map Project in Data access to choose a project."
const count = (block: Block, line: string) => block.root.textContent.split(line).length - 1

/** Every ticket is on screen, on each tab as it is without a picker. */
function unnarrowed(block: Block, what: string) {
  assert.equal(block.picker(), undefined, what)
  assert.deepEqual(block.listed("Tickets"), EVERY, what)
  assert.match(block.text("Waves"), /Width 2 · Depth 2/, what)
  for (const key of ["ENG-101", "ENG-102", "ENG-105", "ENG-106"]) assert.ok(block.text("Now").includes(key), what)
}

test("F33: without the project rows, every ticket and one line; while they load, no line", async () => {
  setStorage(browser(new Map([["control-room.project", "alpha"]])))
  const states: Load<Names>[] = [
    { phase: "not_bound" },
    { phase: "unmapped", columns: ["Name"] },
    { phase: "unavailable" },
    { phase: "error", message: "grant_required" },
  ]
  for (const projects of states) {
    const block = await mount({ projects })
    unnarrowed(block, projects.phase)
    assert.equal(count(block, CONNECT), 1, projects.phase)
  }
  const loading = await mount({ projects: { phase: "loading" } })
  unnarrowed(loading, "loading")
  assert.equal(count(loading, "Data access"), 0)
  // They arrive, and the remembered project holds.
  await loading.update({ projects: ready() })
  assert.equal(loading.chosen(), "Alpha")
})

test("F34: with Project not mapped, every ticket and its own line", async () => {
  const block = await mount({ projectMapped: false, tickets: fixtureP().map((t) => ({ ...t, project: "" })) })
  unnarrowed(block, "not mapped")
  assert.equal(count(block, MAP), 1)
  assert.equal(count(block, CONNECT), 0)
})

test("F35: tickets whose project cannot be read are listed under Unknown project", async () => {
  const block = await mount({ projects: ready([["alpha", "Alpha"]]) })
  assert.deepEqual(block.entries(), ["All projects", "Alpha", "Unknown project", "No project"])
  assert.deepEqual(block.listed("Tickets"), EVERY)
  await block.choose("Unknown project")
  assert.deepEqual(block.listed("Tickets"), ["ENG-102", "ENG-104", "ENG-105"])
})

test("F35: a remembered project with no loaded ticket shows All projects", async () => {
  for (const id of ["idle", "gone"]) {
    setStorage(browser(new Map([["control-room.project", id]])))
    const block = await mount()
    assert.equal(block.chosen(), "All projects")
    assert.deepEqual(block.listed("Tickets"), EVERY)
  }
})

test("F35: a remembered project survives tickets that load after the block opens", async () => {
  setStorage(browser(new Map([["control-room.project", "alpha"]])))
  const block = await mount({ tickets: [] })
  assert.equal(block.chosen(), "All projects")
  await block.update({ tickets: fixtureP() })
  assert.equal(block.chosen(), "Alpha")
})

test("F35: storage that throws leaves All projects, no error, and a picker that works", async () => {
  setStorage(() => {
    throw new Error("The operation is insecure.")
  })
  const block = await mount()
  assert.equal(block.chosen(), "All projects")
  await block.choose("Alpha")
  assert.deepEqual(block.listed("Tickets"), ["ENG-101", "ENG-103"])
})
