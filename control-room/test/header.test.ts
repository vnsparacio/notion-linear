import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { Header } from "../blocks/ticket-header/src/Header"
import { headerView, type Binding, type PageRead } from "../blocks/ticket-header/src/model"

const bound = (columns: Record<string, string> = { status: "s" }) =>
  ({
    status: "success",
    type: "available",
    getPropertyByKey: (key: string) =>
      columns[key] ? { id: columns[key], type: "status" } : null,
  }) as unknown as Binding

const ticket = (status: string, extra: object = {}): PageRead => ({
  type: "data",
  getPropertyById: (id) =>
    id === "s"
      ? ({ id, type: "status", status: { name: status }, ...extra } as never)
      : null,
})

const html = (binding: Binding, page: PageRead) =>
  renderToStaticMarkup(createElement(Header, { view: headerView(binding, page) }))

function strip(markup: string) {
  const steps = [...markup.matchAll(/<li([^>]*)>(.*?)<\/li>/g)]
  return {
    names: steps.map((s) => s[2]),
    current: steps.filter((s) => s[1].includes('aria-current="step"')).map((s) => s[2]),
  }
}

describe("F6: the lifecycle strip", () => {
  const five = ["Backlog", "Ready for Agent", "In Progress", "In Review", "Done"]
  // Status, and the place in the strip where its own name must appear.
  const statuses: [string, number][] = [
    ["Triage", 0],
    ["Watch", 0],
    ["Backlog", 0],
    ["Ready for Agent", 1],
    ["In Progress", 2],
    ["Rework", 2],
    ["In Review", 3],
    ["Merging", 3],
    ["Done", 4],
    ["Canceled", 4],
    ["Duplicate", 4],
  ]

  for (const [status, place] of statuses)
    it(`shows ${status} as the one highlighted step of five`, () => {
      const { names, current } = strip(html(bound(), ticket(status)))
      const expected = five.map((name, i) => (i === place ? status : name))
      assert.deepEqual(names, expected)
      assert.deepEqual(current, [status])
    })

  it("says so, and highlights nothing, for a status it does not know", () => {
    const markup = html(bound(), ticket("Shipping"))
    assert.match(markup, /Shipping/)
    assert.deepEqual(strip(markup).names, [])
  })
})

describe("F22: a column that is not connected, or a ticket that cannot be read", () => {
  const nothingElse = (markup: string) => {
    assert.deepEqual(strip(markup).names, [], "no strip")
    assert.doesNotMatch(markup, /<button|<a /)
    assert.notEqual(markup.replace(/<[^>]*>/g, "").trim(), "", "not empty")
  }

  it("names Status when it is not connected", () => {
    const markup = html(bound({}), ticket("Backlog"))
    assert.match(markup, /Status/)
    assert.doesNotMatch(markup, /cannot be read/)
    nothingElse(markup)
  })

  it("names Status when no database is connected", () => {
    const binding = { status: "success", type: "not_bound" } as Binding
    const markup = html(binding, ticket("Backlog"))
    assert.match(markup, /Tickets/)
    assert.match(markup, /Status/)
    nothingElse(markup)
  })

  const unreadable: [string, Binding, PageRead][] = [
    ["the page is unavailable", bound(), { type: "unreadable" }],
    [
      "the read is refused",
      bound(),
      { type: "unreadable", detail: "No permission." },
    ],
    [
      "the database is unavailable",
      { status: "success", type: "unavailable" } as Binding,
      ticket("Backlog"),
    ],
    ["the status is restricted", bound(), ticket("", { restricted: true, status: null })],
    ["the page has no status value", bound({ status: "other" }), ticket("Backlog")],
  ]
  for (const [name, binding, page] of unreadable)
    it(`says the ticket cannot be read when ${name}`, () => {
      const markup = html(binding, page)
      assert.match(markup, /This ticket cannot be read\./)
      nothingElse(markup)
    })

  it("shows the error when the database cannot be loaded", () => {
    const binding = {
      status: "error",
      error: { message: "Timed out." },
    } as Binding
    const markup = html(binding, ticket("Backlog"))
    assert.match(markup, /Timed out\./)
    nothingElse(markup)
  })

  it("says it is loading before either answer arrives", () => {
    const binding = { status: "success", type: "loading" } as Binding
    assert.match(html(binding, ticket("Backlog")), /Loading/)
    assert.match(html(bound(), { type: "loading" }), /Loading/)
  })
})
