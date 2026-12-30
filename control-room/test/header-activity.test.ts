// The Activity part of the ticket header, with the ids of specs/ENG-59/checks.md.
// The form of a line is defined in docs/schema.md and composed by
// scripts/activity.mjs. The header has its own reader, because a deploy uploads
// only control-room/, so it is held against the script's on the same fixtures.
import assert from "node:assert/strict"
import { readdirSync, readFileSync } from "node:fs"
import { describe, it } from "node:test"
import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { ACTORS as SCRIPT_ACTORS, KINDS as SCRIPT_KINDS, compose, historyEvents, parse } from "../../scripts/activity.mjs"
import { ACTORS, KINDS, splitLines } from "../blocks/ticket-header/src/activity"
import { Header } from "../blocks/ticket-header/src/Header"
import { headerView, type Binding, type PageRead } from "../blocks/ticket-header/src/model"
import worker from "../src/index"

const NOW = Date.parse("2026-12-29T23:00:00Z")

// Nine lines that cover every kind. The seventh is older than the sixth.
const NINE = [
  "2026-12-29T19:42Z | connector | gate | Authorized: yes, Claude / deep",
  "2026-12-29T19:42Z | connector | status | Backlog > Ready for Agent",
  "2026-12-29T19:43Z | claude | run | claimed, attempt 1",
  "2026-12-29T19:43Z | claude | status | Ready for Agent > In Progress",
  "2026-12-29T20:10Z | claude | pr | opened PR #73",
  "2026-12-29T20:11Z | claude | checks | 2/3 at a8f0283",
  "2026-12-29T20:05Z | owner account | comment | commented on the ticket",
  "2026-12-29T20:12Z | claude | run | handed off",
  "2026-12-29T22:58Z | dispatcher | pr | PR #73 at a8f0283, CI passed, review passed",
]
const NEWEST_FIRST = [
  "2m ago dispatcher PR #73 at a8f0283, CI passed, review passed",
  "2h ago claude handed off",
  "2h ago claude checks 2/3 at a8f0283",
  "2h ago claude opened PR #73",
  "2h ago owner account commented on the ticket",
  "3h ago claude Ready for Agent to In Progress",
  "3h ago claude claimed, attempt 1",
  "3h ago connector Backlog to Ready for Agent",
  "3h ago connector Authorized: yes, Claude / deep",
]

/** The property as the block gets rich text: code spans, split by newlines. */
const spans = (lines: string[]) =>
  lines.flatMap((plainText, i) => [
    ...(i ? [{ plainText: "\n" }] : []),
    { plainText, annotations: { code: true } },
  ])

type Options = { activity?: unknown; unmapped?: string[] }

function render({ activity = [], unmapped = [] }: Options = {}) {
  const binding = {
    status: "success",
    type: "available",
    getPropertyByKey: (key: string) => (unmapped.includes(key) ? null : { id: key }),
  } as unknown as Binding
  const property = Array.isArray(activity) ? { type: "rich_text", richText: activity } : activity
  const plain: Record<string, object> = {
    status: { type: "status", status: { name: "In Progress" } },
    updated: { type: "last_edited_time", lastEditedTime: "2026-12-29T22:00:00Z" },
    attempts: { type: "number", number: 1 },
  }
  const page: PageRead = {
    type: "data",
    getPropertyById: (id) =>
      (id === "activity" ? property : plain[id] ?? { type: "rich_text", richText: [] }) as never,
  }
  return renderToStaticMarkup(createElement(Header, { view: headerView(binding, page, NOW) }))
}

const part = (markup: string) => /<section class="activity".*<\/section>/s.exec(markup)?.[0] ?? ""
const without = (markup: string) => markup.replace(part(markup), "")
const text = (markup: string) => markup.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim()
const rows = (markup: string) => [...markup.matchAll(/<li[^>]*>(.*?)<\/li>/gs)].map((m) => text(m[1]))

/** The rows shown at once, and those behind "Show all". */
function shown(markup: string) {
  const activity = part(markup)
  const rest = /<details>.*<\/details>/s.exec(activity)?.[0] ?? ""
  return {
    first: rows(activity.replace(rest, "")),
    rest: rows(rest),
    summary: text(/<summary>(.*?)<\/summary>/s.exec(rest)?.[1] ?? ""),
  }
}

describe("F9: newest first, five rows and Show all", () => {
  it("sorts by time, shows five, and keeps the other four behind Show all 9", () => {
    const { first, rest, summary } = shown(render({ activity: spans(NINE) }))
    assert.deepEqual(first, NEWEST_FIRST.slice(0, 5))
    assert.equal(summary, "Show all 9")
    assert.deepEqual(rest, NEWEST_FIRST.slice(5))
  })

  it("is closed until chosen, and needs no button", () => {
    const markup = render({ activity: spans(NINE) })
    assert.doesNotMatch(markup, /<details[^>]*open|<button/)
  })

  it("has the full time on each row, in UTC", () => {
    const markup = part(render({ activity: spans(NINE) }))
    assert.match(markup, /<time dateTime="2026-12-29T22:58Z" title="2026-12-29 22:58 UTC">2m ago<\/time>/)
    assert.equal([...markup.matchAll(/<time /g)].length, 9)
  })

  it("comes below the run panel", () => {
    const markup = render({ activity: spans(NINE) })
    assert.ok(markup.indexOf('aria-label="Run"') < markup.indexOf('class="activity"'))
  })

  it("has no Show all for five lines", () => {
    const { first, rest, summary } = shown(render({ activity: spans(NINE.slice(0, 5)) }))
    assert.equal(first.length, 5)
    assert.deepEqual([rest, summary], [[], ""])
  })

  it("keeps identical lines, each one", () => {
    const line = "2026-12-29T20:00Z | GitHub | comment | commented on PR #92"
    const { first, rest } = shown(render({ activity: spans(Array(6).fill(line)) }))
    assert.equal(first.length + rest.length, 6)
  })

  const forms: [string, unknown[]][] = [
    ["plain text", [{ plainText: NINE.join("\n") }]],
    ["<code> tags and <br />", [{ plainText: NINE.map((l) => `<code>${l}</code>`).join("<br />") }]],
    ["backticks", [{ plainText: NINE.map((l) => `\`${l}\``).join("\n") }]],
    ["spans with the newline inside", NINE.map((l) => ({ plainText: `${l}\n` }))],
  ]
  for (const [name, activity] of forms)
    it(`reads the value as ${name}`, () => {
      const { first, rest } = shown(render({ activity }))
      assert.deepEqual([...first, ...rest], NEWEST_FIRST)
    })
})

describe("F14: nothing logged, or not connected", () => {
  const empty = render({ activity: [] })
  const unmapped = render({ unmapped: ["activity"] })

  it("says that nothing is recorded yet", () => {
    assert.equal(text(part(empty)), "Activity No activity recorded yet.")
  })

  it("says that the column is not connected", () => {
    assert.equal(text(part(unmapped)), "Activity Activity is not connected.")
  })

  it("leaves the strip, verdict, evidence and run panel as they are", () => {
    assert.equal(without(empty), without(unmapped))
    assert.equal(without(empty), without(render({ activity: spans(NINE) })))
    for (const markup of [empty, unmapped]) {
      assert.match(markup, /class="strip"/)
      assert.match(markup, /class="verdict"/)
      assert.match(markup, /aria-label="Evidence"/)
      assert.match(markup, /aria-label="Run"/)
      assert.doesNotMatch(markup, /map these columns/)
    }
  })

  const bad: [string, unknown][] = [
    ["restricted", { type: "rich_text", richText: null, restricted: true }],
    ["of another type", { type: "select", select: { name: "x" } }],
    ["without its rich text", { type: "rich_text" }],
    ["an item without plain text", [{ type: "mention" }]],
    ["a null item", [null]],
    ["text that is not a string", [{ plainText: 7 }]],
  ]
  for (const [name, activity] of bad)
    it(`keeps the header when the value is ${name}`, () => {
      const markup = render({ activity })
      assert.equal(text(part(markup)), "Activity Activity cannot be read.")
      assert.equal(without(markup), without(empty))
    })
})

describe("F15: a line that does not fit the form", () => {
  it("is shown as it is in its place, and the others as usual", () => {
    const lines = NINE.map((line, i) => (i === 4 ? "hello" : line))
    const { first, rest } = shown(render({ activity: spans(lines) }))
    const expected: string[] = NEWEST_FIRST.filter((row) => !row.endsWith("opened PR #73"))
    // Just above the line it follows in the stored value.
    expected.splice(expected.indexOf("3h ago claude Ready for Agent to In Progress"), 0, "hello")
    assert.deepEqual([...first, ...rest], expected)
  })

  it("puts the notice of removed lines where the older lines were", () => {
    const { first } = shown(render({ activity: spans(["2 older lines removed", ...NINE.slice(0, 3)]) }))
    assert.equal(first.at(-1), "2 older lines removed")
  })

  const misfits = [
    "2026-12-29T20:00Z | somebody | run | claimed",
    "2026-12-29T20:00Z | claude | note | claimed",
    "2026-13-29T20:00Z | claude | run | claimed",
    "2026-12-29T20:00Z | claude | run | ",
  ]
  for (const line of misfits)
    it(`does not read ${line} as an event`, () => {
      const markup = part(render({ activity: spans([line]) }))
      assert.deepEqual(rows(markup), [line.trim()])
      assert.doesNotMatch(markup, /<time/)
    })

  it("shows the text of a line as text, never as a link or markup", () => {
    const hostile = [
      "2026-12-29T20:00Z | claude | run | [a](http://example.com) https://github.com/o/r <img src=x>",
      '<a href="https://github.com/o/r">raw</a> **bold**',
    ]
    const markup = part(render({ activity: spans(hostile) }))
    assert.doesNotMatch(markup, /<a[ >]|<img|<strong| href="/)
    assert.match(markup, /&lt;img src=x&gt;/)
    assert.match(markup, /&lt;a href=/)
  })
})

describe("the header's reader of lines agrees with scripts/activity.mjs", () => {
  const fixtures = new URL("../../scripts/test/fixtures/activity/", import.meta.url)
  const read = (file: string) => JSON.parse(readFileSync(new URL(file, fixtures), "utf8"))
  const agree = (value: string) =>
    assert.deepEqual(splitLines(value), parse(value).map((line) => line.text))
  const row = { Authorized: "__YES__", Runner: "Claude", Route: "deep" }

  for (const file of readdirSync(fixtures))
    it(`on ${file}`, () => {
      const fixture = read(file)
      if (file.startsWith("history")) agree(compose("", historyEvents(fixture, row)))
      else [fixture.written, fixture.read].forEach(agree)
    })

  it("on a value with a notice, a raw line and a double backtick", () => {
    agree("`1 older line removed`\nhello\n\n`` a ` b ``\n<code>x</code><br/>y\r\n`z`")
  })

  it("knows the same actors and kinds", () => {
    assert.deepEqual([...ACTORS], SCRIPT_ACTORS)
    assert.deepEqual([...KINDS], SCRIPT_KINDS)
  })
})

describe("F10: what the header may do", () => {
  type Declared = {
    key: string
    config: { manifest: { grants: unknown; dataSources: { tickets: { properties: Record<string, unknown> } } } }
  }
  const { manifest } = (worker.manifest.capabilities as unknown as Declared[]).find(
    (c) => c.key === "ticketHeader"
  )!.config

  it("declares Activity as a text column, with the same two grants", () => {
    assert.deepEqual(manifest.dataSources.tickets.properties.activity, { name: "Activity", type: "rich_text" })
    assert.deepEqual(manifest.grants, [
      { action: "page.read", resource: "data_source:tickets" },
      { action: "network.fetch", resource: "https://github.com" },
    ])
  })

  it("has no call that writes, and renders no HTML from a value", () => {
    const dir = new URL("../blocks/ticket-header/src/", import.meta.url)
    const source = readdirSync(dir).map((f) => readFileSync(new URL(f, dir), "utf8")).join("\n")
    assert.doesNotMatch(source, /\.update\(|updatePage|createPage|\.create\(|fetch\(|XMLHttpRequest|innerHTML|dangerouslySetInnerHTML/i)
  })
})
