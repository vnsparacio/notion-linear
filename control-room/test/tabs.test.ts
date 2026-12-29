import assert from "node:assert/strict"
import { test } from "node:test"
import { createElement, type ReactElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { isMapped, readLoad, type Binding } from "../blocks/control-room/src/load.ts"
import { gateWrite } from "../blocks/control-room/src/model.ts"
import { gateProperties, readTicket, REQUIRED } from "../blocks/control-room/src/notion.ts"
import { TabBar, TabbedView, TABS, type Tab } from "../blocks/control-room/src/Tabs.tsx"

const MAP_WORKSTREAM = "Map Workstream in Data access to see workstream warnings."

function render(tab: Tab, over: { ready?: boolean; workstreamMapped?: boolean } = {}) {
  return renderToStaticMarkup(
    createElement(TabbedView, {
      tab,
      onSelect: () => {},
      now: createElement("p", null, "the now view"),
      ready: true,
      workstreamMapped: true,
      ...over,
    })
  )
}

/** The opening tag and contents of one tab's panel. */
function panel(html: string, tab: Tab) {
  const found = html.match(new RegExp(`<div[^>]*id="panel-${tab}"[^>]*>.*?(?=<div[^>]*role="tabpanel"|$)`))
  assert.ok(found, `no panel for ${tab}`)
  return { open: found[0].slice(0, found[0].indexOf(">") + 1), html: found[0] }
}

test("F6: Now is the first tab, then Tickets and Waves", () => {
  assert.deepEqual([...TABS], ["Now", "Tickets", "Waves"])
})

test("F6: each tab button says whether it is selected", () => {
  for (const selected of TABS) {
    const buttons = render(selected).match(/<button[^>]*role="tab"[^>]*>[^<]*<\/button>/g) ?? []
    assert.equal(buttons.length, 3)
    buttons.forEach((button, i) => {
      assert.ok(button.includes(`aria-selected="${TABS[i] === selected}"`), button)
      assert.ok(button.includes('type="button"'), button)
      assert.ok(button.endsWith(`>${TABS[i]}</button>`), button)
    })
  }
})

test("F6: only the chosen panel shows, and Now stays mounted behind the others", () => {
  for (const selected of TABS) {
    const html = render(selected)
    for (const tab of TABS)
      assert.equal(/ hidden=""/.test(panel(html, tab).open), tab !== selected, `${selected}: ${tab}`)
    assert.ok(panel(html, "Now").html.includes("the now view"))
    // The tab buttons are outside the panels, so a key on them never reaches Now.
    assert.ok(html.indexOf('role="tablist"') < html.indexOf('role="tabpanel"'))
  }
})

test("F6: pressing a tab button only chooses that tab", () => {
  const chosen: string[] = []
  const bar = TabBar({ tab: "Now", onSelect: (t) => chosen.push(t) })
  const buttons = (bar.props as { children: ReactElement<{ onClick(): void }>[] }).children
  for (const button of buttons) button.props.onClick()
  assert.deepEqual(chosen, ["Now", "Tickets", "Waves"])
})

test("F16: the gate reaches Notion as one update of all four properties", () => {
  assert.deepEqual(gateProperties(gateWrite("Codex", "standard")), {
    authorized: { type: "checkbox", checkbox: true },
    runner: { type: "select", select: { name: "Codex" } },
    route: { type: "select", select: { name: "standard" } },
    status: { type: "status", status: { name: "Ready for Agent" } },
  })
})

const bound = (keys: string[]) =>
  ({
    status: "success",
    type: "available",
    getPropertyByKey: (key: string) => (keys.includes(key) ? { key } : undefined),
  }) as unknown as Binding

test("F20: the block still loads with Workstream unmapped", () => {
  const binding = bound(Object.keys(REQUIRED))
  const load = readLoad(binding, { status: "success", items: [], hasMore: false }, REQUIRED, "rows")
  assert.deepEqual(load, { phase: "ready", rows: "rows" })
  assert.equal(isMapped(binding, "workstream"), false)
  assert.equal(isMapped(bound(["workstream"]), "workstream"), true)
  assert.equal(isMapped({ status: "success", type: "loading" }, "workstream"), false)
})

test("F20: a ticket reads its workstream, and is empty without one", () => {
  const read = (workstream: unknown) =>
    readTicket("page", {
      lastEditedTime: "2026-12-29T00:00:00.000Z",
      getPropertyByKey: ((key: string) => {
        if (key === "title") return { type: "title", title: [{ plainText: "t" }] }
        if (key === "status") return { type: "status", status: { name: "Backlog" } }
        return key === "workstream" ? workstream : undefined
      }) as never,
    })?.workstream
  assert.equal(read({ type: "select", select: { name: "control-room" } }), "control-room")
  assert.equal(read({ type: "select", select: null }), "")
  assert.equal(read(undefined), "")
})

test("F20: Waves asks for Workstream to be mapped, and only when it is not", () => {
  assert.ok(panel(render("Waves", { workstreamMapped: false }), "Waves").html.includes(MAP_WORKSTREAM))
  assert.ok(!render("Waves").includes(MAP_WORKSTREAM))
  assert.ok(!panel(render("Tickets", { workstreamMapped: false }), "Tickets").html.includes(MAP_WORKSTREAM))
})

test("F21: with no rows to show, Tickets and Waves list and claim nothing", () => {
  for (const tab of ["Tickets", "Waves"] as const) {
    const html = panel(render(tab, { ready: false, workstreamMapped: false }), tab).html
    assert.equal(html.replace(/<[^>]*>/g, ""), "")
  }
})
