import assert from "node:assert/strict"
import { test } from "node:test"
import {
  ago,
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
    workstream: "",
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

const keys = (ts: Ticket[]) => ts.map((t) => t.key)
const gated = { authorized: true, runner: "Claude", route: "standard" }

test("F4: open blockers and priority do not remove a ticket from Authorize", () => {
  const ts = [
    ticket({ key: "ENG-1", status: "In Progress" }),
    ticket({ key: "ENG-2", status: "Backlog", blockedBy: ["ENG-1", "gone"] }),
    ticket({ key: "ENG-3", status: "Backlog", blockedByTruncated: true }),
    ticket({ key: "ENG-4", status: "Backlog", authorized: true }),
    ticket({ key: "ENG-5", status: "Backlog", agentBlocked: true }),
  ]
  const q = needsYou(ts)
  assert.deepEqual(keys(q.authorize), ["ENG-2", "ENG-3"])
  // Ticked: in no section. Blocked: under Agent blocked only.
  assert.deepEqual(keys(q.blocked), ["ENG-5"])
  assert.deepEqual(keys([...q.merge, ...q.triage]), [])
})

test("F5: Triage is listed with its source, and Watch is not listed", () => {
  const ts = [
    ticket({ key: "ENG-1", status: "Triage", source: "Product Scout" }),
    ticket({ key: "ENG-2", status: "Watch" }),
    ticket({ key: "ENG-3", status: "Triage", agentBlocked: true }),
  ]
  const q = needsYou(ts)
  assert.deepEqual(q.triage.map((t) => [t.key, t.source]), [["ENG-1", "Product Scout"]])
  assert.deepEqual(keys(q.blocked), ["ENG-3"])
  assert.equal(queueLength(q), 2)
})

test("F7: longest without an edit first, and no edit time before all", () => {
  const cases = [
    { section: "blocked", over: { status: "Backlog", agentBlocked: true } },
    { section: "merge", over: { status: "In Review" } },
    { section: "triage", over: { status: "Triage" } },
    { section: "running", over: { status: "In Progress" } },
  ] as const
  for (const { section, over } of cases) {
    const ts = [
      ticket({ ...over, key: "ENG-1", updated: "2026-12-29T11:00:00Z" }),
      ticket({ ...over, key: "ENG-2", updated: "2026-12-27T11:00:00Z" }),
      ticket({ ...over, key: "ENG-3", updated: null }),
    ]
    const rows = section === "running" ? running(ts) : needsYou(ts)[section]
    assert.deepEqual(keys(rows), ["ENG-3", "ENG-2", "ENG-1"], section)
  }
})

test("F8: by priority, then ticket number, in Authorize and Up next", () => {
  const order: [key: string, priority: string][] = [
    ["ENG-9", "Urgent"],
    ["ENG-8", "High"],
    ["ENG-7", "Medium"],
    ["ENG-6", "Low"],
    ["ENG-2", ""],
    ["ENG-10", ""],
    ["", ""],
  ]
  for (const status of ["Backlog", "Ready for Agent"]) {
    const ts = [...order]
      .reverse()
      .map(([key, priority]) => ticket({ id: key || "none", key, priority, status }))
    const rows = status === "Backlog" ? needsYou(ts).authorize : upNext(ts)
    assert.deepEqual(keys(rows), order.map(([key]) => key), status)
  }
})

test("F9: only a closed or loaded-and-closed blocker is finished", () => {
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
    "Canceled",
    "Duplicate",
  ]
  const blockers = statuses.map((status) => ticket({ id: status, status }))
  const t = ticket({ id: "t", blockedBy: [...statuses, "not loaded"] })
  assert.deepEqual(
    openBlockers(t, index([...blockers, t])).map((b) => b.id),
    [...statuses.slice(0, 8), "not loaded"]
  )
})

test("F10: a blocker list too long to read holds only a Ready for Agent ticket", () => {
  const long = { ...gated, blockedByTruncated: true }
  const byId = index([])
  assert.equal(dispatchable(ticket({ ...long, status: "Ready for Agent" }), byId), false)
  assert.equal(dispatchable(ticket({ ...long, status: "In Progress" }), byId), true)
  assert.equal(dispatchable(ticket({ ...long, status: "Rework" }), byId), true)
})

const NOW = Date.parse("2026-12-29T12:00:00Z")
const before = (seconds: number) => new Date(NOW - seconds * 1000).toISOString()

test("F12: a relative age is rounded down, and empty with no edit time", () => {
  const cases: [seconds: number, text: string][] = [
    [0, "now"],
    [59, "now"],
    [60, "1m"],
    [119, "1m"],
    [3599, "59m"],
    [3600, "1h"],
    [86399, "23h"],
    [86400, "1d"],
    [2 * 86400 - 1, "1d"],
  ]
  for (const [seconds, text] of cases) assert.equal(ago(before(seconds), NOW), text)
  assert.equal(ago(null, NOW), "")
})

test("F18: every pair that is not allowed is refused", () => {
  for (const [runner, route] of [
    ["", ""],
    ["Claude", ""],
    ["", "deep"],
    ["Codex", "pi"],
    ["Local", "standard"],
  ])
    assert.throws(() => gateWrite(runner, route), `${runner} ${route}`)
})

test("F23: unticking Agent blocked answers it in any status", () => {
  for (const status of ["Triage", "Backlog", "Ready for Agent", "In Progress", "In Review"]) {
    const t = ticket({ status, agentBlocked: true })
    assert.equal(needsYou([t]).blocked.length, 1, status)
    assert.equal(needsYou([{ ...t, agentBlocked: false }]).blocked.length, 0, status)
  }
})

test("F24: Running lists In Progress and Merging that are not blocked", () => {
  const ts = [
    ticket({ key: "ENG-1", status: "In Progress" }),
    ticket({ key: "ENG-2", status: "Merging" }),
    ticket({ key: "ENG-3", status: "In Progress", agentBlocked: true }),
    ticket({ key: "ENG-4", status: "Merging", agentBlocked: true }),
    ticket({ key: "ENG-5", status: "Rework" }),
    ticket({ key: "ENG-6", status: "In Review" }),
    ticket({ key: "ENG-7", status: "Done" }),
  ]
  assert.deepEqual(keys(running(ts)), ["ENG-1", "ENG-2"])
})

test("F26: silent from 45 minutes without an edit, not before", () => {
  assert.ok(!isSilent(ticket({ updated: before(45 * 60 - 1) }), NOW))
  assert.ok(isSilent(ticket({ updated: before(45 * 60) }), NOW))
  assert.ok(!isSilent(ticket({ updated: null }), NOW))
})

test("F27: PR ready is not silent, in any case", () => {
  for (const agentStatus of ["PR ready", "claude: PR READY", "codex: pr Ready, waiting"])
    assert.ok(!isSilent(ticket({ updated: before(86400), agentStatus }), NOW), agentStatus)
})

test("F28: blockers and a bad pair do not remove a ticket from Up next", () => {
  const ts = [
    ticket({ ...gated, key: "ENG-1", status: "Ready for Agent", blockedBy: ["gone"] }),
    ticket({ ...gated, key: "ENG-2", status: "Ready for Agent", route: "pi" }),
    ticket({ ...gated, key: "ENG-3", status: "Ready for Agent", agentBlocked: true }),
    ticket({ ...gated, key: "ENG-4", status: "In Progress" }),
    ticket({ ...gated, key: "ENG-5", status: "Backlog" }),
  ]
  assert.deepEqual(keys(upNext(ts)), ["ENG-1", "ENG-2"])
})

test("F29: all Rework first, each status in priority and number order", () => {
  const ts = [
    ticket({ key: "ENG-1", status: "Ready for Agent", priority: "Urgent" }),
    ticket({ key: "ENG-5", status: "Rework", priority: "Low" }),
    ticket({ key: "ENG-4", status: "Rework", priority: "Low" }),
    ticket({ key: "ENG-3", status: "Ready for Agent", priority: "High" }),
    ticket({ key: "ENG-6", status: "Rework", priority: "High" }),
  ]
  assert.deepEqual(keys(upNext(ts)), ["ENG-6", "ENG-4", "ENG-5", "ENG-1", "ENG-3"])
})

test("F30: an unticked ticket is listed, labelled Not authorized", () => {
  for (const status of ["Ready for Agent", "Rework"]) {
    const t = ticket({ key: "ENG-1", status })
    assert.deepEqual(keys(upNext([t])), ["ENG-1"], status)
    assert.equal(waitReason(t, index([t])), "Not authorized", status)
  }
})

test("F31: the first reason that applies is the only one", () => {
  // Every reason from F30 to F34 applies; removing each in turn shows the next.
  const byId = index([])
  const t = ticket({
    status: "Ready for Agent",
    runner: "Claude",
    route: "pi",
    blockedBy: ["gone"],
    blockedByTruncated: true,
  })
  assert.equal(waitReason(t, byId), "Not authorized")
  const ticked = { ...t, authorized: true }
  assert.equal(waitReason(ticked, byId), "Claude and pi are not an allowed pair")
  const paired = { ...ticked, route: "deep" }
  assert.equal(waitReason(paired, byId), "Has more blockers than the block can read")
  const short = { ...paired, blockedByTruncated: false }
  assert.equal(waitReason(short, byId), "Starts when a ticket this block cannot read is done")
  assert.equal(waitReason({ ...short, blockedBy: [] }, byId), "Waiting for a worker")
})

test("F32: a pair that is not allowed is named, with the empty half spelled out", () => {
  const cases: [runner: string, route: string, reason: string][] = [
    ["", "", "No runner and no route are not an allowed pair"],
    ["", "deep", "No runner and deep are not an allowed pair"],
    ["Codex", "", "Codex and no route are not an allowed pair"],
    ["Local", "standard", "Local and standard are not an allowed pair"],
  ]
  for (const status of ["Ready for Agent", "Rework"])
    for (const [runner, route, reason] of cases) {
      const t = ticket({ status, authorized: true, runner, route })
      assert.equal(waitReason(t, index([])), reason)
    }
})

test("F33: a Ready for Agent ticket with too many blockers says so", () => {
  const t = ticket({ ...gated, status: "Ready for Agent", blockedByTruncated: true })
  assert.equal(waitReason(t, index([])), "Has more blockers than the block can read")
})

test("F34: open blockers are named, closed ones are not", () => {
  const blockers = [
    ticket({ key: "ENG-1", status: "In Progress" }),
    ticket({ key: "ENG-2", status: "In Review" }),
    ticket({ key: "ENG-3", status: "Done" }),
  ]
  const byId = index(blockers)
  const wait = (blockedBy: string[]) =>
    waitReason(ticket({ ...gated, status: "Ready for Agent", blockedBy }), byId)
  assert.equal(wait(["ENG-1", "ENG-3"]), "Starts when ENG-1 is done")
  assert.equal(wait(["ENG-1", "ENG-2", "ENG-3"]), "Starts when ENG-1, ENG-2 are done")
  assert.equal(
    wait(["ENG-1", "gone"]),
    "Starts when ENG-1, a ticket this block cannot read are done"
  )
  assert.equal(wait(["ENG-3"]), "Waiting for a worker")
})

test("F35: Rework is a fix round, whatever its blockers say", () => {
  const byId = index([])
  for (const over of [{ blockedBy: ["gone"] }, { blockedByTruncated: true }, {}]) {
    const t = ticket({ ...gated, ...over, status: "Rework" })
    assert.equal(waitReason(t, byId), "Fix round, waiting for a worker")
  }
  assert.equal(
    waitReason(ticket({ ...gated, status: "Ready for Agent" }), byId),
    "Waiting for a worker"
  )
})
