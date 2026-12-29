// The gate on the Now view and a ticket's Recommended route (specs/ENG-15,
// F17 and F43).
import assert from "node:assert/strict"
import { test } from "node:test"
import { createElement, isValidElement, type ReactElement, type ReactNode } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { ControlRoom } from "../blocks/control-room/src/ControlRoom.tsx"
import { dispatchable, type Ticket } from "../blocks/control-room/src/model.ts"
import { gateProperties, readTicket, REQUIRED } from "../blocks/control-room/src/notion.ts"
import { NowSelected } from "../blocks/control-room/src/Tabs.tsx"

function ticket(over: Partial<Ticket> = {}): Ticket {
  return {
    id: "page",
    key: "ENG-1",
    title: "t",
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

type Props = {
  children?: ReactNode
  onClick?: () => void
  onKeyDown?: (event: unknown) => void
  "aria-pressed"?: boolean
}

function elements(node: ReactNode): ReactElement<Props>[] {
  if (Array.isArray(node)) return node.flatMap(elements)
  if (!isValidElement<Props>(node)) return []
  return [node, ...elements(node.props.children)]
}

function text(node: ReactNode): string {
  if (Array.isArray(node)) return node.map(text).join("")
  if (typeof node === "string" || typeof node === "number") return String(node)
  return isValidElement<Props>(node) ? text(node.props.children) : ""
}

/** A press of a button, by its label, or of a key on the view. */
type Step = string | { key: string }

/**
 * The Now view after each step in turn, with what it wrote. A step runs while
 * the view renders, so React renders it again with the new state.
 */
function room(t: Ticket, ...steps: Step[]) {
  const writes: unknown[] = []
  const page = { updateByKey: async (update: unknown) => (writes.push(update), { status: "success" }) }
  let tree: ReactNode = null
  let done = 0
  function Probe() {
    tree = ControlRoom({ tickets: [t], pages: new Map([[t.id, page as never]]), readOnly: false })
    const step = steps[done]
    if (step !== undefined) {
      done++
      if (typeof step === "string") {
        const button = elements(tree).find((e) => e.type === "button" && text(e) === step)
        assert.ok(button, `no button "${step}"`)
        button.props.onClick!()
      } else {
        const view = elements(tree).find((e) => e.props.onKeyDown)!
        view.props.onKeyDown!({ key: step.key, target: { closest: () => null }, preventDefault: () => {} })
      }
    }
    return tree as ReactElement
  }
  // Keys and writes work only while Now is the selected tab.
  renderToStaticMarkup(createElement(NowSelected.Provider, { value: true }, createElement(Probe)))
  assert.equal(done, steps.length)

  const buttons = elements(tree).filter((e) => e.type === "button")
  const group = (legend: string) => {
    const set = elements(tree).find(
      (e) => e.type === "fieldset" && elements(e).some((c) => c.type === "legend" && text(c) === legend)
    )
    return set ? elements(set).filter((e) => e.type === "button") : []
  }
  const pressed = (legend: string) =>
    text(group(legend).find((b) => b.props["aria-pressed"]))
  const confirm = buttons.map(text).find((label) => label.startsWith("Authorize for "))
  return {
    writes,
    open: confirm !== undefined,
    confirm,
    runner: pressed("Runner"),
    routes: group("Route").map(text),
    route: pressed("Route"),
  }
}

test("F17: the gate opens on the first pairing route of Route, Recommended route, the first allowed", () => {
  const cases: [Partial<Ticket>, string][] = [
    [{}, "Claude · standard"],
    [{ recommendedRoute: "deep" }, "Claude · deep"],
    [{ route: "standard", recommendedRoute: "deep" }, "Claude · standard"],
    [{ route: "deep", recommendedRoute: "standard" }, "Claude · deep"],
    [{ runner: "Codex", recommendedRoute: "deep" }, "Codex · deep"],
    [{ runner: "Local", recommendedRoute: "swift" }, "Local · swift"],
    [{ runner: "Local", route: "deep", recommendedRoute: "swift" }, "Local · swift"],
    [{ recommendedRoute: "pi" }, "Claude · standard"],
    [{ route: "pi", recommendedRoute: "deep" }, "Claude · deep"],
    [{ route: "pi", recommendedRoute: "swift" }, "Claude · standard"],
  ]
  for (const [over, pair] of cases) {
    const after = room(ticket(over), "Authorize")
    assert.equal(after.confirm, `Authorize for ${pair}`, JSON.stringify(over))
    assert.deepEqual(after.writes, [], "opening the gate writes nothing")
  }
  assert.equal(room(ticket({ recommendedRoute: "deep" }), { key: "a" }).confirm, "Authorize for Claude · deep")
})

test("F17: the recommended route's button says so, selected or not", () => {
  const onStandard = room(ticket({ route: "standard", recommendedRoute: "deep" }), "Authorize")
  assert.deepEqual(onStandard.routes, ["standard", "deep (recommended)"])
  assert.equal(onStandard.route, "standard")

  const picked = room(ticket({ recommendedRoute: "deep" }), "Authorize", "standard")
  assert.deepEqual(picked.routes, ["standard", "deep (recommended)"])
  assert.equal(picked.confirm, "Authorize for Claude · standard")

  // With no recommendation, or one that pairs with another runner, no mark.
  for (const recommendedRoute of ["", "pi"])
    assert.deepEqual(room(ticket({ recommendedRoute }), "Authorize").routes, ["standard", "deep"])
})

test("F17: changing Runner keeps the route if it pairs, else takes the recommendation, else the first", () => {
  const kept = room(ticket({ recommendedRoute: "deep" }), "Authorize", "standard", "Codex")
  assert.equal(kept.confirm, "Authorize for Codex · standard")

  const recommended = room(ticket({ recommendedRoute: "swift" }), "Authorize", "Local")
  assert.equal(recommended.confirm, "Authorize for Local · swift")
  assert.deepEqual(recommended.routes, ["pi", "swift (recommended)"])

  const first = room(ticket({ recommendedRoute: "deep" }), "Authorize", "Local")
  assert.equal(first.confirm, "Authorize for Local · pi")

  const back = room(ticket({ recommendedRoute: "deep" }), "Authorize", "Local", "Claude")
  assert.equal(back.confirm, "Authorize for Claude · deep")
  assert.deepEqual(back.writes, [])
})

test("F17: Cancel and Esc close the gate, and only the confirm button writes", async () => {
  for (const close of ["Cancel", { key: "Escape" }]) {
    const after = room(ticket({ recommendedRoute: "deep" }), "Authorize", close)
    assert.equal(after.open, false)
    assert.deepEqual(after.writes, [])
  }
  const confirmed = room(ticket({ recommendedRoute: "deep" }), "Authorize", "Authorize for Claude · deep")
  await Promise.resolve()
  assert.deepEqual(confirmed.writes, [
    {
      properties: gateProperties({
        authorized: true,
        runner: "Claude",
        route: "deep",
        status: "Ready for Agent",
      }),
    },
  ])
})

const values: Record<string, unknown> = {
  title: { type: "title", title: [{ plainText: "t" }] },
  status: { type: "status", status: { name: "Backlog" } },
}
const read = (recommendedRoute?: unknown) =>
  readTicket("page", {
    lastEditedTime: "",
    getPropertyByKey: (key: string) =>
      (key === "recommendedRoute" ? recommendedRoute : values[key]) as never,
  })

test("F43: Recommended route is read; empty, unmapped or restricted is no recommendation", () => {
  assert.equal(read({ type: "select", select: { name: "deep" } })?.recommendedRoute, "deep")
  const none = {
    empty: { type: "select", select: null },
    unmapped: undefined,
    restricted: { type: "select", restricted: true },
  }
  for (const [name, value] of Object.entries(none))
    assert.equal(read(value)?.recommendedRoute, "", name)
})

test("F43: the block works without the column", () => {
  assert.ok(!("recommendedRoute" in REQUIRED))
})

test("F43: a recommendation never counts towards the gate", () => {
  const t = ticket({ authorized: true, runner: "Claude", recommendedRoute: "deep", status: "Ready for Agent" })
  assert.equal(dispatchable(t, new Map([[t.id, t]])), false)
})
