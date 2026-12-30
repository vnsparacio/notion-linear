// The project picker on screen (specs/ENG-18, F24 to F35 and F54 to F63): the whole block below
// the data loading, mounted on Fixture P. Its rules alone are in
// projects.test.ts. Every write goes to a fake page: no test touches Notion.
import assert from "node:assert/strict"
import { afterEach, test } from "node:test"
import { container, find, focused, leaveFrame, pointer, pressOn, props, setStorage, type Node } from "./dom.ts"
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
  pointer.fine = true
  focused.node = null
})

type Over = { tickets?: Ticket[]; projects?: Load<Names>; projectMapped?: boolean; readOnly?: boolean }

/**
 * Mounts the block, as one load of the page would. The picker's list is kept
 * open, so that its entries can be read, unless `closed` leaves it to the test.
 */
async function open(first: Over = {}, closed = false) {
  const root = container()
  const react = createRoot(root as never)
  let now = { tickets: fixtureP(), projects: ready(), projectMapped: true, readOnly: false, ...first }
  let tab: Tab = "Now"
  const writes: string[] = []
  /** Holds each write until it is released, when a test sets it. */
  let gate: Promise<void> | null = null
  const render = () =>
    act(async () => {
      const pages = new Map(
        now.tickets.map((t) => [
          t.id,
          {
            get: async () => {
              await gate
              return { status: "error", error: { code: "does_not_exist", message: "gone" } }
            },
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
          onSelect: (next: Tab) => void (tab = next),
        })
      )
    })
  const draw = async () => {
    await render()
    if (!closed && opener() && !isOpen()) await press()
  }
  /** The button that opens the picker's list, and whether it is open. */
  const opener = () => picker() && find(picker(), (n) => n.nodeName === "BUTTON")[0]
  const isOpen = () => opener().attributes["aria-expanded"] === "true"
  const press = () => click(opener(), "Project")
  const filter = () => picker() && find(picker(), (n) => n.attributes["aria-label"] === "Filter projects")[0]

  const panel = (name: Tab) => find(root, (n) => n.attributes.id === `panel-${name}`)[0]
  const button = (label: RegExp, within: Node = root) =>
    find(within, (n) => n.nodeName === "BUTTON" && label.test(n.textContent))[0]
  const labelled = (label: string, within: Node = root) => {
    const found = find(within, (n) => n.nodeName === "LABEL" && n.firstChild?.nodeValue === label)
    assert.ok(found.length <= 1, `${found.length} selects labelled ${label}`)
    return found[0] && find(found[0], (n) => n.nodeName === "SELECT")[0]
  }
  /** The picker's fieldset, by its legend. */
  const picker = () =>
    find(root, (n) => n.nodeName === "FIELDSET" && find(n, (c) => c.nodeName === "LEGEND")[0]?.textContent === "Project")[0]
  const choices = () => (picker() ? find(picker(), (n) => n.nodeName === "LABEL") : [])
  const entries = () => (picker() ? choices().map((l) => l.textContent) : undefined)
  const boxOf = (label: string) => {
    const found = choices().find((l) => l.textContent === label)
    assert.ok(found, `no entry ${label}`)
    return find(found, (n) => n.nodeName === "INPUT")[0]
  }
  /** The ticked entries, as one line. */
  const chosen = () =>
    choices()
      .map((l) => l.textContent)
      .filter((label) => props(boxOf(label)).checked)
      .join(", ")
  /** Ticks or unticks one entry. */
  const flip = (label: string) => act(async () => props(boxOf(label)).onChange!({}))
  const select = async (node: Node, label: string) => {
    const option = node.options.find((o) => o.textContent === label)
    assert.ok(option, `no entry ${label}`)
    const { value } = props(option)
    await act(async () => props(node).onChange!({ target: { value } }))
  }
  const click = (node: Node | undefined, label: string) => {
    assert.ok(node, `no button ${label}`)
    assert.ok(!props(node).disabled, `${label} is disabled`)
    return act(async () => props(node).onClick!())
  }
  const box = (key: string) =>
    find(panel("Tickets"), (n) => n.nodeName === "INPUT" && n.attributes["aria-label"] === `Select ${key}`)[0]
  // The Now view: its rows, its ticks, its keys and whatever is open in it.
  const inNow = (match: (n: Node) => boolean) => find(panel("Now"), match)
  const classed = (name: string) => (n: Node) => (n.attributes.class ?? "").split(" ").includes(name)
  const row = (key: string) =>
    inNow((n) => classed("row")(n) && find(n, classed("key"))[0]?.textContent === key)[0]
  const nowBox = (key: string) =>
    inNow((n) => n.nodeName === "INPUT" && n.attributes["aria-label"] === `Select ${key}`)[0]
  const now_ = {
    /** The keys of the rows under Needs you, in the order shown. */
    rows: () => inNow(classed("row")).map((n) => find(n, classed("key"))[0].textContent),
    /** The keys of the Running and Up next cards. */
    cards: () => find(inNow((n) => n.nodeName === "ASIDE")[0], classed("key")).map((n) => n.textContent),
    strip: () =>
      Object.fromEntries(
        find(inNow(classed("stages"))[0], (n) => n.nodeName === "LI").map((li) => [
          li.childNodes[0].textContent,
          Number(li.childNodes[1].textContent),
        ])
      ),
    headings: () => inNow((n) => n.nodeName === "H3").map((n) => n.attributes.class),
    selected: () => find(inNow(classed("selected"))[0], classed("key"))[0].textContent,
    select: (key: string) => act(async () => props(row(key)).onClick!()),
    key: (name: string) =>
      act(async () =>
        (props(inNow(classed("room"))[0]) as unknown as { onKeyDown(event: unknown): void }).onKeyDown({
          key: name,
          metaKey: false,
          ctrlKey: false,
          altKey: false,
          target: { closest: () => null },
          preventDefault() {},
        })
      ),
    tick: (key: string) => {
      const node = nowBox(key)
      assert.ok(node, `no checkbox for ${key}`)
      return act(async () => props(node).onChange!({}))
    },
    ticked: () => EVERY.filter((key) => nowBox(key) && props(nowBox(key)).checked),
    bar: () => inNow(classed("bulkbar"))[0],
    bulk: () => inNow(classed("bulkpanel"))[0],
    result: () => inNow(classed("bulkresult"))[0],
    gate: () => inNow(classed("gate"))[0],
    textarea: () => inNow((n) => n.nodeName === "TEXTAREA")[0],
    type: (value: string) => {
      const node = now_.textarea()
      assert.ok(node, "no text box")
      return act(async () => props(node).onChange!({ target: { value } }))
    },
    button: (label: RegExp) => button(label, panel("Now")),
    press: (label: RegExp, key = "") => click(button(label, key ? row(key) : panel("Now")), String(label)),
    pair: () => {
      const radio = inNow((n) => props(n)?.type === "radio")[0]
      return act(async () => props(radio).onChange!({}))
    },
  }
  await draw()
  return {
    now: now_,
    opener,
    isOpen,
    pressOpener: press,
    filter,
    typeFilter: (value: string) => {
      const node = filter()
      assert.ok(node, "no filter box")
      return act(async () => props(node).onChange!({ target: { value } }))
    },
    /** A key pressed with the focus in the picker. True if the picker took it. */
    pickerKey: async (key: string) => {
      const holder = find(root, (n) => Boolean(props(n)?.onKeyDown) && n.contains(opener()))
      assert.equal(holder.length, 1, "only the picker itself may see keys pressed in it")
      let taken = false
      await act(async () =>
        props(holder[0]).onKeyDown!({ key, nativeEvent: { isComposing: false }, preventDefault: () => (taken = true) })
      )
      return taken
    },
    /** The focus moves from the picker to `to`, or to nothing the block knows. */
    focusMoves: (to: Node | null) => {
      const holder = find(root, (n) => Boolean(props(n)?.onBlur) && n.contains(opener()))[0]
      assert.ok(holder, "nothing sees the focus leave the picker")
      return act(async () => props(holder).onBlur!({ currentTarget: holder, relatedTarget: to }))
    },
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
      find(panel(name), (n) => n.attributes.class === "key").map((n) => n.textContent).sort(),
    flip,
    /** Leaves one entry ticked alone. */
    choose: async (label: string) => {
      await flip("All projects")
      if (label !== "All projects") await flip(label)
    },
    toTab: async (name: Tab) => {
      await click(button(new RegExp(`^${name}$`)), name)
      await draw()
    },
    update: (over: Over) => {
      now = { ...now, ...over }
      return draw()
    },
    tick: (key: string) => {
      const node = box(key)
      assert.ok(node, `no checkbox for ${key}`)
      return act(async () => props(node).onChange!({}))
    },
    ticked: () => fixtureP().map((t) => t.key).filter((key) => box(key) && props(box(key)).checked),
    press: (label: RegExp) => click(button(label, panel("Tickets")), String(label)),
    /** Picks the first pair in the open panel. */
    pair: () => {
      const radio = find(panel("Tickets"), (n) => props(n)?.type === "radio")[0]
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
async function mount(over?: Over, closed = false): Promise<Block> {
  const block = await open(over, closed)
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
  const order = find(block.root, (n) => n === block.picker() || n.attributes.role === "tablist")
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
  assert.equal(block.chosen(), "All projects")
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
  await block.update({}) // the picker is on screen now: open its list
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

// Several projects at once (the ENG-95 amendment, F54 to F57).

test("F54: Alpha and Beta together, on all three tabs", async () => {
  const block = await mount()
  await block.flip("Beta")
  await block.flip("Alpha")
  assert.equal(block.chosen(), "Alpha, Beta")
  const both = EVERY.filter((key) => key !== "ENG-106")
  assert.deepEqual(block.listed("Tickets"), both)
  assert.deepEqual(block.listed("Waves"), both)
  assert.deepEqual(block.now.rows(), ["ENG-105", "ENG-104", "ENG-101", "ENG-102", "ENG-103"])
  await block.flip("Beta")
  await block.flip("No project")
  assert.deepEqual(block.listed("Tickets"), ["ENG-101", "ENG-103", "ENG-106"])
  assert.deepEqual(block.writes, [])
})

test("F55: All projects is ticked when nothing else is, and clears the rest", async () => {
  const block = await mount()
  assert.equal(block.chosen(), "All projects")
  // Unticking it leaves it ticked: there is nothing else to show.
  await block.flip("All projects")
  assert.equal(block.chosen(), "All projects")
  await block.flip("Alpha")
  await block.flip("Beta")
  await block.flip("All projects")
  assert.equal(block.chosen(), "All projects")
  assert.deepEqual(block.listed("Tickets"), EVERY)
  await block.flip("Alpha")
  await block.flip("Alpha")
  assert.equal(block.chosen(), "All projects")
})

test("F55: unticking one of two projects unticks its tickets, and no other", async () => {
  const block = await mount()
  await block.toTab("Tickets")
  await block.flip("Alpha")
  await block.flip("Beta")
  await block.tick("ENG-101")
  await block.tick("ENG-102")
  await block.flip("Beta")
  assert.deepEqual(block.ticked(), ["ENG-101"])
  await block.flip("Beta")
  assert.deepEqual(block.ticked(), ["ENG-101"])
})

test("F56: two projects are chosen again after a reload, and so is one the old picker kept", async () => {
  const storage = browser()
  setStorage(storage)
  const before = await mount()
  await before.flip("Alpha")
  await before.flip("No project")
  await before.close()
  const after = await mount()
  assert.equal(after.chosen(), "Alpha, No project")
  await after.close()
  setStorage(browser(new Map([["control-room.project", "beta"]])))
  assert.equal((await mount()).chosen(), "Beta")
})

test("F56: a remembered project comes back when it is offered, until the owner changes the choice", async () => {
  const kept = () => browser(new Map([["control-room.project", '["alpha","beta"]']]))
  const alphaOnly = fixtureP().filter((t) => t.project === "alpha")
  setStorage(kept())
  const waits = await mount({ tickets: alphaOnly })
  assert.equal(waits.chosen(), "Alpha")
  await waits.update({ tickets: fixtureP() })
  assert.equal(waits.chosen(), "Alpha, Beta")
  await waits.close()

  // What is kept after a change is what is ticked on screen.
  setStorage(kept())
  const changed = await mount({ tickets: [...alphaOnly, ticket(106)] })
  await changed.flip("No project")
  await changed.update({ tickets: fixtureP() })
  assert.equal(changed.chosen(), "Alpha, No project")
})

test("F57: the line on Now speaks of these projects when several are chosen", async () => {
  const block = await mount()
  await block.flip("Alpha")
  assert.match(block.text("Now"), /4 more need you outside this project\./)
  await block.flip("Beta")
  assert.match(block.text("Now"), /1 more needs you outside these projects\./)
  await block.flip("No project")
  assert.doesNotMatch(block.text("Now"), /outside th/)
})

// Now follows the picker too (specs/ENG-15, F51 to F53).

const OUTSIDE = /\d+ more needs? you outside this project\./g
const outside = (block: Block) => block.text("Now").match(OUTSIDE) ?? []

test("F51: with Alpha chosen, the strip, Needs you, Running and Up next cover Alpha only", async () => {
  const block = await mount()
  assert.deepEqual(block.now.rows(), ["ENG-105", "ENG-104", "ENG-101", "ENG-102", "ENG-103", "ENG-106"])
  await block.choose("Alpha")
  assert.deepEqual(block.now.rows(), ["ENG-101", "ENG-103"])
  assert.deepEqual(block.now.headings(), ["authorize"])
  assert.deepEqual(block.now.cards(), [])
  assert.deepEqual(
    Object.entries(block.now.strip()).filter(([, n]) => n > 0),
    [["Backlog", 2]]
  )
  // The blocker is in Beta, and is still named.
  assert.match(block.text("Now"), /after ENG-104/)
  assert.doesNotMatch(block.text("Now"), /unknown/)
  assert.deepEqual(block.writes, [])
})

test("F51: Running and Up next are narrowed, and a blocker in another project is still named", async () => {
  const block = await mount({
    tickets: [
      ...fixtureP(),
      ticket(107, { project: "alpha", status: "In Progress" }),
      ticket(108, { project: "beta", status: "In Progress" }),
      ticket(109, {
        project: "alpha",
        status: "Ready for Agent",
        authorized: true,
        runner: "Claude",
        route: "standard",
        blockedBy: ["page-104"],
      }),
      ticket(110, { project: "beta", status: "Rework", authorized: true, runner: "Claude", route: "deep" }),
    ],
  })
  await block.choose("Alpha")
  assert.deepEqual(block.now.cards(), ["ENG-107", "ENG-109"])
  assert.match(block.text("Now"), /Starts when ENG-104 is done/)
})

test("F51: the keys move over the shown rows only", async () => {
  const block = await mount()
  await block.now.select("ENG-102")
  await block.choose("Alpha")
  // The selected row is hidden, so the first one shown is selected.
  assert.equal(block.now.selected(), "ENG-101")
  await block.now.key("j")
  assert.equal(block.now.selected(), "ENG-103")
  await block.now.key("j")
  assert.equal(block.now.selected(), "ENG-103")
  await block.now.key("k")
  assert.equal(block.now.selected(), "ENG-101")
})

test("F52: the line counts the Needs you rows the picker hides", async () => {
  const block = await mount({
    // Hidden, but not waiting on the owner: these two are not counted.
    tickets: [
      ...fixtureP(),
      ticket(107, { project: "beta", status: "Done" }),
      ticket(108, { project: "beta", status: "In Progress" }),
    ],
  })
  assert.deepEqual(outside(block), [])
  await block.choose("Alpha")
  assert.deepEqual(outside(block), ["4 more need you outside this project."])
  await block.choose("All projects")
  assert.deepEqual(outside(block), [])
})

test("F52: one row reads in the singular, no row has no line, and an empty Alpha says both", async () => {
  const mine = ticket(1, { project: "alpha", status: "Done" })
  const theirs = ticket(2, { project: "beta" })
  const one = await mount({ tickets: [mine, theirs] })
  await one.choose("Alpha")
  assert.deepEqual(outside(one), ["1 more needs you outside this project."])
  assert.match(one.text("Now"), /Nothing is waiting on you\./)
  await one.update({ tickets: [mine, { ...theirs, status: "Done" }] })
  assert.deepEqual(outside(one), [])
  assert.match(one.text("Now"), /Nothing is waiting on you\./)
})

test("F53: a hidden tick is dropped, and with one left the bar and the panel go", async () => {
  const block = await mount()
  await block.now.tick("ENG-101")
  await block.now.tick("ENG-102")
  await block.now.press(/^Authorize 2$/)
  assert.ok(block.now.bulk())
  await block.choose("Alpha")
  assert.deepEqual(block.now.ticked(), ["ENG-101"])
  assert.equal(block.now.bar(), undefined)
  assert.equal(block.now.bulk(), undefined)
  await block.choose("All projects")
  assert.deepEqual(block.now.ticked(), ["ENG-101"])
  assert.equal(block.now.bulk(), undefined)
  assert.deepEqual(block.writes, [])
})

test("F53: a panel that stays open writes the shown ticks only, and its result stays", async () => {
  const block = await mount()
  for (const key of ["ENG-101", "ENG-102", "ENG-103"]) await block.now.tick(key)
  await block.now.press(/^Authorize 3$/)
  await block.now.pair()
  await block.choose("Alpha")
  await block.now.press(/^Authorize 2 tickets for/)
  await runEnds()
  assert.deepEqual(block.writes, ["ENG-101", "ENG-103"])
  const result = "Authorized: ENG-101, ENG-103."
  assert.ok(block.now.result().textContent.includes(result))
  await block.choose("No project")
  assert.ok(block.now.result().textContent.includes(result))
})

test("F53: a gate on a hidden ticket closes, and does not come back", async () => {
  const block = await mount()
  await block.now.press(/^Authorize$/, "ENG-102")
  assert.ok(block.now.gate())
  await block.choose("Alpha")
  assert.equal(block.now.gate(), undefined)
  await block.choose("All projects")
  assert.equal(block.now.gate(), undefined)
  // Enter opens a gate again. It does not write one.
  await block.now.select("ENG-102")
  await block.now.key("Enter")
  assert.ok(block.now.gate())
  assert.deepEqual(block.writes, [])
})

test("F53: project rows that arrive late close a gate on a ticket they hide", async () => {
  setStorage(browser(new Map([["control-room.project", "alpha"]])))
  const block = await mount({ projects: { phase: "loading" } })
  await block.now.press(/^Authorize$/, "ENG-102")
  await block.update({ projects: ready() })
  assert.equal(block.chosen(), "Alpha")
  assert.equal(block.now.gate(), undefined)
})

test("F53: a note form on a hidden ticket is not drawn and cannot send; its text is kept", async () => {
  const block = await mount()
  await block.now.press(/^Answer$/, "ENG-105")
  await block.now.type("Use the second one.")
  await block.choose("Alpha")
  assert.equal(block.now.textarea(), undefined)
  assert.equal(block.now.button(/^Send/), undefined)
  assert.doesNotMatch(block.text("Now"), /no longer waiting on you/)
  // Enter and R act on the shown row, which has no form.
  await block.now.key("Enter")
  assert.ok(block.now.gate())
  await block.choose("All projects")
  assert.equal(props(block.now.textarea()).value, "Use the second one.")
  assert.deepEqual(block.writes, [])
})

test("F53: a form kept from a row the ticket left is hidden with its ticket too", async () => {
  const block = await mount()
  await block.now.press(/^Answer$/, "ENG-105")
  await block.update({ tickets: fixtureP().map((t) => ({ ...t, agentBlocked: false })) })
  assert.ok(block.now.textarea())
  await block.choose("Alpha")
  assert.equal(block.now.textarea(), undefined)
  assert.equal(block.now.button(/^Send/), undefined)
})

const writesOnNow: [string, (block: Block) => Promise<void>][] = [
  [
    "a gate",
    async ({ now }) => {
      await now.press(/^Authorize$/, "ENG-101")
      await now.press(/^Authorize for/)
    },
  ],
  ["a triage move", ({ now }) => now.press(/^Backlog/, "ENG-106")],
  [
    "an answer",
    async ({ now }) => {
      await now.press(/^Answer$/, "ENG-105")
      await now.type("Yes.")
      await now.press(/^Send answer$/)
    },
  ],
  [
    "a bulk authorize",
    async ({ now }) => {
      await now.tick("ENG-101")
      await now.tick("ENG-102")
      await now.press(/^Authorize 2$/)
      await now.pair()
      await now.press(/^Authorize 2 tickets for/)
    },
  ],
]
for (const [what, start] of writesOnNow)
  test(`F53: while ${what} is being written the picker is disabled, and enabled after it`, async () => {
    const block = await mount()
    const release = block.hold()
    await start(block)
    assert.equal(props(block.picker()).disabled, true)
    await block.choose("Alpha")
    assert.equal(block.chosen(), "All projects")
    release()
    await until("the picker is enabled", () => !props(block.picker()).disabled)
  })

/** `n` projects named "Project 1" and so on, each with one ticket. */
function many(n: number): Over {
  const ids = Array.from({ length: n }, (_, i) => `p${i + 1}`)
  return {
    tickets: ids.map((id, i) => ticket(201 + i, { project: id })),
    projects: ready(ids.map((id, i) => [id, `Project ${i + 1}`])),
  }
}

test("F58: closed, the picker is one button that says what is chosen", async () => {
  const block = await mount({}, true)
  assert.equal(block.isOpen(), false)
  assert.deepEqual(block.entries(), [])
  assert.equal(block.opener().textContent, "All projects")

  await block.pressOpener()
  for (const [label, text] of [["Alpha", "Alpha"], ["Beta", "2 projects"], ["Beta", "Alpha"], ["No project", "2 projects"]]) {
    await block.flip(label)
    assert.equal(block.opener().textContent, text)
  }
  assert.equal(block.opener().attributes.title, "Alpha, No project")
  await block.pressOpener()
  assert.deepEqual(block.entries(), [])
  assert.equal(block.opener().textContent, "2 projects")
})

test("F59: the list stays open while entries are ticked, and the views follow", async () => {
  const block = await mount({}, true)
  await block.pressOpener()
  assert.deepEqual(block.entries(), ["All projects", "Alpha", "Beta", "No project"])
  await block.flip("Alpha")
  assert.ok(block.isOpen())
  assert.deepEqual(block.listed("Tickets"), ["ENG-101", "ENG-103"])
  await block.flip("Beta")
  assert.ok(block.isOpen())
  assert.deepEqual(block.listed("Tickets"), ["ENG-101", "ENG-102", "ENG-103", "ENG-104", "ENG-105"])
  assert.deepEqual(block.writes, [])
})

test("F60: more than 8 entries get a filter box, and no fewer", async () => {
  assert.ok(!(await mount(many(8))).filter())
  assert.ok((await mount(many(9))).filter())
})

test("F60: the filter narrows the list, never the choice, and starts empty each time", async () => {
  const block = await mount(many(12), true)
  await block.pressOpener()
  await block.flip("Project 3")
  await block.typeFilter("ECT 1")
  assert.deepEqual(block.entries(), ["All projects", "Project 1", "Project 10", "Project 11", "Project 12"])
  await block.flip("Project 11")
  assert.deepEqual(block.listed("Tickets"), ["ENG-203", "ENG-211"])

  await block.typeFilter("zzz")
  assert.deepEqual(block.entries(), ["All projects"])
  assert.match(block.picker().textContent, /No match\./)
  assert.equal(block.opener().textContent, "2 projects")

  await block.pressOpener()
  await block.pressOpener()
  assert.equal(props(block.filter()).value, "")
  assert.equal(block.entries()!.length, 13)
  assert.equal(block.chosen(), "Project 11, Project 3") // sorted by name
})

test("F61: Esc closes the list and gives the button the focus", async () => {
  const block = await mount({}, true)
  await block.pressOpener()
  await block.flip("Alpha")
  await block.pickerKey("Escape")
  assert.equal(block.isOpen(), false)
  assert.equal(focused.node, block.opener())
  assert.equal(block.opener().textContent, "Alpha")
})

test("F61: a press or the focus elsewhere in the block closes the list, and one inside it does not", async () => {
  const block = await mount({}, true)
  await block.pressOpener()
  const inside = find(block.picker(), (n) => n.nodeName === "INPUT")[0]
  await act(async () => pressOn(inside))
  await block.focusMoves(inside)
  await block.focusMoves(null) // a press on plain text, or on a button in Safari
  assert.ok(block.isOpen())

  await act(async () => pressOn(block.panel("Now")))
  assert.equal(block.isOpen(), false)
  await block.pressOpener()
  await block.focusMoves(block.panel("Now"))
  assert.equal(block.isOpen(), false)
})

test("F62: the list closes when the frame loses the focus", async () => {
  const block = await mount({}, true)
  await block.pressOpener()
  await act(async () => leaveFrame())
  assert.equal(block.isOpen(), false)
})

test("F63: keys pressed in the picker are not the Now view's", async () => {
  const block = await mount(many(9))
  for (const key of ["j", "x", "1", "Enter", " "]) assert.equal(await block.pickerKey(key), false, key)
  assert.ok(block.isOpen())
})

test("F63: opening gives the filter box the focus with a mouse, and not on touch", async () => {
  const mouse = await mount(many(9), true)
  await mouse.pressOpener()
  assert.equal(focused.node, mouse.filter())

  focused.node = null
  pointer.fine = false
  const touch = await mount(many(9), true)
  await touch.pressOpener()
  assert.ok(touch.filter())
  assert.equal(focused.node, null)
})
