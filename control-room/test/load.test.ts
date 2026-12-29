import assert from "node:assert/strict"
import { randomUUID } from "node:crypto"
import { test } from "node:test"
import { initCustomBlock } from "@notionhq/custom-blocks"
import { NotionDataSource } from "@notionhq/custom-blocks/data-sources"
import {
  connect,
  feedsFor,
  freshFeeds,
  readLoad,
  rowsToShow,
  type Binding,
  type Feeds,
  type Load,
  type Result,
} from "../blocks/control-room/src/load.ts"

const REQUIRED = { title: "Title", authorized: "Authorized" }
const LOADING: Binding = { status: "success", type: "loading" }
const bound = (...keys: string[]) =>
  ({
    status: "success",
    type: "available",
    getPropertyByKey: (key: string) => (keys.includes(key) ? {} : null),
  }) as unknown as Binding
const BOUND = bound("title", "authorized")
const query = (status: Result["status"], message = "") =>
  ({ status, items: [], hasMore: false, error: { message } }) as unknown as Result
const failedBinding = {
  status: "error",
  error: { message: "source broke" },
} as unknown as Binding

test("a load is ready only when the database and the query both answered", () => {
  const read = (binding: Binding, result: Result) =>
    readLoad(binding, result, REQUIRED, "rows")
  assert.deepEqual(read(LOADING, query("success")), { phase: "loading" })
  assert.deepEqual(read(BOUND, query("loading")), { phase: "loading" })
  assert.deepEqual(read(BOUND, query("success")), { phase: "ready", rows: "rows" })
  assert.deepEqual(read(BOUND, query("error", "too long")), {
    phase: "error",
    message: "too long",
  })
  assert.deepEqual(read(failedBinding, query("success")), {
    phase: "error",
    message: "source broke",
  })
  for (const type of ["unavailable", "not_bound"] as const)
    assert.deepEqual(read({ status: "success", type }, query("success")), {
      phase: type,
    })
  assert.deepEqual(read(bound("title"), query("success")), {
    phase: "unmapped",
    columns: ["Authorized"],
  })
})

test("loaded rows stay through a failure and a retry, until the next good load", () => {
  let kept: string | null = null
  const after = (load: Load<string>) => (kept = rowsToShow(kept, load))

  assert.equal(after({ phase: "loading" }), null)
  assert.equal(after({ phase: "error", message: "no" }), null)
  assert.equal(after({ phase: "ready", rows: "first" }), "first")
  assert.equal(after({ phase: "error", message: "no" }), "first")
  assert.equal(after({ phase: "loading" }), "first")
  assert.equal(after({ phase: "error", message: "again" }), "first")
  assert.equal(after({ phase: "ready", rows: "second" }), "second")
})

test("rows are dropped once the database cannot be shown, and do not come back", () => {
  for (const load of [
    { phase: "unavailable" },
    { phase: "not_bound" },
    { phase: "unmapped", columns: ["Title"] },
  ] as Load<string>[]) {
    assert.equal(rowsToShow("first", load), null)
    assert.equal(rowsToShow(rowsToShow("first", load), { phase: "loading" }), null)
  }
})

test("a new attempt starts from loading, not from the last attempt's answers", () => {
  const old: Feeds = { attempt: 0, binding: BOUND, result: query("error", "no") }
  assert.equal(feedsFor(old, 0), old)
  assert.deepEqual(feedsFor(old, 1), freshFeeds(1))
  assert.equal(
    readLoad(feedsFor(old, 1).binding, feedsFor(old, 1).result, REQUIRED, "").phase,
    "loading"
  )
})

// A stand-in for Notion around the real SDK, to see what the block sends.
function fakeHost() {
  type Message = Record<string, any>
  const sent: Message[] = []
  let receive: (event: unknown) => void = () => {}
  const parent = {
    postMessage(message: Message) {
      sent.push(message)
      if (message.type !== "connect") return
      const { requestId } = message
      queueMicrotask(() => {
        say({ type: "connectResult", requestId, status: "success", protocolVersion: message.supportedProtocolVersions[0] })
        say({
          type: "init",
          requestId: "init-1",
          instance: { type: "page", blockId: randomUUID() },
          manifest: {
            version: 1,
            dataSources: { tickets: { name: "Tickets", properties: {} } },
          },
          preferences: { theme: "light", contrastMode: "standard" },
        })
      })
    },
  }
  const say = (data: Message) => receive({ source: parent, data })
  Object.assign(globalThis, {
    window: {
      parent,
      location: { href: "https://block.invalid/" },
      addEventListener: (_: string, listener: (event: unknown) => void) => (receive = listener),
      removeEventListener: () => {},
      setTimeout,
      clearTimeout,
    },
  })
  return { sent, say }
}

const tick = () => new Promise((resolve) => setTimeout(resolve, 10))

test("retrying sends the query again, and a good answer then shows the rows", async () => {
  const host = fakeHost()
  await initCustomBlock()

  const source = NotionDataSource.fromKey("tickets")
  const tickets = source.createQuery()
  let feeds = freshFeeds(0)
  const listen = (patch: Partial<Feeds>) => (feeds = { ...feeds, ...patch })
  const last = (type: string) => host.sent.findLast((m) => m.type === type)!
  const count = (type: string) => host.sent.filter((m) => m.type === type).length
  const load = () => readLoad(feeds.binding, feeds.result, {}, "queue")
  const bind = () =>
    host.say({
      type: "dataSourceSnapshotChanged",
      requestId: last("subscribeToDataSource").requestId,
      status: "available",
      dataSource: { properties: [] },
    })
  const answer = (rest: object) =>
    host.say({
      type: "queryDataSourceResult",
      subscriptionId: last("queryDataSource").subscriptionId,
      ...rest,
    })

  const release = connect(source, tickets, 999, listen)
  await tick()
  bind()
  answer({
    status: "error",
    error: { code: "request_timeout", message: "Took too long.", isRetryable: true },
  })
  assert.deepEqual(load(), { phase: "error", message: "Took too long." })
  assert.equal(count("queryDataSource"), 1)

  // What pressing "Try again" does: release, then subscribe again.
  release()
  feeds = feedsFor(feeds, 1)
  const releaseAgain = connect(source, tickets, 999, listen)
  await tick()
  assert.equal(count("unsubscribeDataSourceQuery"), 1)
  assert.equal(count("queryDataSource"), 2)
  assert.equal(count("unsubscribeFromDataSource"), 1)
  assert.equal(count("subscribeToDataSource"), 2)
  assert.equal(load().phase, "loading")

  bind()
  answer({ status: "success", items: [], hasMore: false })
  assert.deepEqual(load(), { phase: "ready", rows: "queue" })

  releaseAgain()
  // Loading again writes nothing.
  const reading = ["connect", "initResult", "ready", "resize", "subscribeToDataSource", "unsubscribeFromDataSource", "queryDataSource", "unsubscribeDataSourceQuery"]
  assert.deepEqual(host.sent.filter((m) => !reading.includes(m.type)), [])
})
