import assert from "node:assert/strict"
import { test } from "node:test"
import {
  allowedPair,
  dispatchable,
  gateWrite,
  isSilent,
  needsYou,
  openBlockers,
  queueLength,
  running,
  stageCounts,
  upNext,
  waitReason,
  type Ticket,
} from "../blocks/control-room/src/model.ts"

function ticket(over: Partial<Ticket>): Ticket {
  return {
    id: over.key ?? "x",
    key: "ENG-1",
    title: "t",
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
    updated: null,
    ...over,
  }
}
const index = (ts: Ticket[]) => new Map(ts.map((t) => [t.id, t]))

test("only the pairs in docs/schema.md are allowed", () => {
  assert.ok(allowedPair("Claude", "standard"))
  assert.ok(allowedPair("Codex", "deep"))
  assert.ok(allowedPair("Local", "pi"))
  assert.ok(!allowedPair("Claude", "pi"))
  assert.ok(!allowedPair("Local", "deep"))
  assert.ok(!allowedPair("", "standard"))
  assert.ok(!allowedPair("Claude", ""))
})

test("the gate write sets all four properties, or throws", () => {
  assert.deepEqual(gateWrite("Claude", "deep"), {
    authorized: true,
    runner: "Claude",
    route: "deep",
    status: "Ready for Agent",
  })
  assert.throws(() => gateWrite("Claude", "swift"))
})

test("a blocker counts until it is Done, Canceled or Duplicate", () => {
  const a = ticket({ key: "ENG-1", id: "a", status: "In Review" })
  const b = ticket({ key: "ENG-2", id: "b", status: "Done" })
  const c = ticket({ key: "ENG-3", id: "c", blockedBy: ["a", "b", "gone"] })
  const open = openBlockers(c, index([a, b, c]))
  assert.deepEqual(open.map((o) => o.id), ["a", "gone"])
})

test("blockers gate a waiting ticket, not one already in progress", () => {
  const blocker = ticket({ key: "ENG-1", id: "a", status: "In Progress" })
  const base = { authorized: true, runner: "Claude", route: "standard", blockedBy: ["a"] }
  const waiting = ticket({ ...base, key: "ENG-2", id: "b", status: "Ready for Agent" })
  const started = ticket({ ...base, key: "ENG-3", id: "c", status: "In Progress" })
  const byId = index([blocker, waiting, started])
  assert.equal(dispatchable(waiting, byId), false)
  assert.equal(dispatchable(started, byId), true)
  assert.equal(waitReason(waiting, byId), "Starts when ENG-1 is done")
})

test("not dispatchable without the tick or with a bad pair", () => {
  const byId = index([])
  assert.equal(dispatchable(ticket({ runner: "Claude", route: "deep" }), byId), false)
  assert.equal(
    dispatchable(ticket({ authorized: true, runner: "Claude", route: "pi" }), byId),
    false
  )
})

// The results table of specs/ENG-7/spec.md: ticked and paired, per status,
// without and with an open blocker.
const RESULTS: [check: string, status: string, free: boolean, blocked: boolean][] = [
  ["F1", "Ready for Agent", true, false],
  ["F2", "In Progress", true, true],
  ["F2", "Rework", true, true],
  ["F3", "In Review", false, false],
  ["F3", "Merging", false, false],
  ["F4", "Done", false, false],
  ["F4", "Canceled", false, false],
  ["F4", "Duplicate", false, false],
  ["F5", "Triage", false, false],
  ["F5", "Watch", false, false],
  ["F5", "Backlog", false, false],
]
const PAIRS = [
  { runner: "Claude", route: "standard" },
  { runner: "Codex", route: "deep" },
  { runner: "Local", route: "pi" },
]

for (const [check, status, free, blocked] of RESULTS) {
  test(`${check}: ${status}, ticked and paired`, () => {
    const blocker = ticket({ key: "ENG-1", id: "a", status: "In Progress" })
    const byId = index([blocker])
    for (const pair of PAIRS) {
      const t = ticket({ ...pair, authorized: true, status })
      assert.equal(dispatchable(t, byId), free)
      assert.equal(dispatchable({ ...t, blockedBy: ["a"] }, byId), blocked)
    }
  })
}

test("F6: false in every status without the tick or with a bad pair", () => {
  const byId = index([])
  const bad = [
    { authorized: false, runner: "Claude", route: "standard" },
    { authorized: true, runner: "Claude", route: "" },
    { authorized: true, runner: "", route: "standard" },
    { authorized: true, runner: "Claude", route: "pi" },
  ]
  for (const [, status] of RESULTS) {
    for (const gate of bad) {
      assert.equal(dispatchable(ticket({ ...gate, status }), byId), false, status)
    }
  }
})

test("the queue is sectioned by the owner's action", () => {
  const ts = [
    ticket({ key: "ENG-1", status: "In Progress", agentBlocked: true }),
    ticket({ key: "ENG-2", status: "In Review" }),
    ticket({ key: "ENG-3", status: "Backlog", priority: "Low" }),
    ticket({ key: "ENG-4", status: "Backlog", priority: "High" }),
    ticket({ key: "ENG-5", status: "Backlog", authorized: true }),
    ticket({ key: "ENG-6", status: "Triage" }),
    ticket({ key: "ENG-7", status: "Done", agentBlocked: true }),
    ticket({ key: "ENG-8", status: "In Progress" }),
  ]
  const q = needsYou(ts)
  assert.deepEqual(q.blocked.map((t) => t.key), ["ENG-1"])
  assert.deepEqual(q.merge.map((t) => t.key), ["ENG-2"])
  assert.deepEqual(q.authorize.map((t) => t.key), ["ENG-4", "ENG-3"])
  assert.deepEqual(q.triage.map((t) => t.key), ["ENG-6"])
  assert.equal(queueLength(q), 5)
  assert.deepEqual(running(ts).map((t) => t.key), ["ENG-8"])
})

test("a blocked ticket moved to Rework is answered, and queued for a fix round", () => {
  const answered = ticket({
    key: "ENG-1",
    status: "Rework",
    agentBlocked: true,
    authorized: true,
    runner: "Claude",
    route: "standard",
  })
  const unanswered = ticket({ key: "ENG-2", status: "Ready for Agent", agentBlocked: true })
  const ts = [answered, unanswered]
  assert.deepEqual(needsYou(ts).blocked.map((t) => t.key), ["ENG-2"])
  assert.deepEqual(upNext(ts).map((t) => t.key), ["ENG-1"])
  assert.equal(waitReason(answered, index(ts)), "Fix round, waiting for a worker")
})

test("a ticket with no Ticket ID sorts after numbered ones of the same priority", () => {
  const ts = [
    ticket({ id: "a", key: "", status: "Backlog", priority: "High" }),
    ticket({ id: "b", key: "ENG-9", status: "Backlog", priority: "High" }),
  ]
  assert.deepEqual(needsYou(ts).authorize.map((t) => t.id), ["b", "a"])
})

test("rework goes ahead of new work in the dispatch order", () => {
  const ts = [
    ticket({ key: "ENG-1", status: "Ready for Agent", priority: "Urgent" }),
    ticket({ key: "ENG-2", status: "Rework", priority: "Low" }),
  ]
  assert.deepEqual(upNext(ts).map((t) => t.key), ["ENG-2", "ENG-1"])
})

test("a quiet worker is flagged, a PR waiting on CI is not", () => {
  const now = Date.parse("2026-12-29T12:00:00Z")
  const old = "2026-12-29T11:00:00Z"
  assert.ok(isSilent(ticket({ updated: old, agentStatus: "claude: running checks" }), now))
  assert.ok(!isSilent(ticket({ updated: old, agentStatus: "claude: PR ready; waiting on CI" }), now))
  assert.ok(!isSilent(ticket({ updated: "2026-12-29T11:50:00Z" }), now))
})

test("F6: the strip counts every status that is not closed, in lifecycle order", () => {
  const statuses = [
    "Triage",
    "Watch",
    "Backlog",
    "Ready for Agent",
    "In Progress",
    "Rework",
    "In Review",
    "Merging",
    "Done",
  ]
  // A different number of tickets in each, so no count can stand in for another.
  const ts = [...statuses, "Canceled", "Duplicate"].flatMap((status, i) =>
    Array.from({ length: i + 1 }, (_, n) => ticket({ id: `${status}-${n}`, status }))
  )
  assert.deepEqual(
    stageCounts(ts),
    statuses.map((stage, i) => ({ stage, count: i + 1 }))
  )
  assert.deepEqual(
    stageCounts([]),
    statuses.map((stage) => ({ stage, count: 0 }))
  )
})
