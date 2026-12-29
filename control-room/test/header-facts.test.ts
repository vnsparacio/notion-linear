// The verdict, the evidence and the run panel of the ticket header, with the
// ids of specs/ENG-17/checks.md. The strip and F22 are in header.test.ts.
import assert from "node:assert/strict"
import { readdirSync, readFileSync } from "node:fs"
import { describe, it } from "node:test"
import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { Header } from "../blocks/ticket-header/src/Header"
import { ACTIVITY, COLUMNS, headerView, type Binding, type PageRead } from "../blocks/ticket-header/src/model"
import worker from "../src/index"

const NOW = Date.parse("2026-12-29T18:00:00Z")
const PIN = "69d0539d1e43c034f5b8f9f5609375a4d902a536"
const PR = "https://github.com/o/r/pull/46"
const SPEC = `https://github.com/o/r/tree/${PIN}/specs/ENG-17`

const line = (over: Record<string, string> = {}) => {
  const f = {
    pr: "46", head: "1a2b3c4", checked: "2026-12-29T15:00Z", ci: "passed", review: "passed",
    threads: "0", fixes: "0/2", risk: "eligible", policy: "recommend", next: "merge-ready",
    reason: "all-checks-passed", ...over,
  }
  return `PR #${f.pr} head=${f.head} checked=${f.checked} ci=${f.ci} review=${f.review} threads=${f.threads} ` +
    `fixes=${f.fixes} risk=${f.risk} policy=${f.policy} next=${f.next} reason=${f.reason}`
}

type Row = Record<keyof typeof COLUMNS, string | number | null>
const T: Row = {
  status: "In Review", pr: PR, prStatus: line(), checks: "6/6 at 1a2b3c4", spec: SPEC,
  specRevision: `${PIN}: F1, F2, F3, F4, F5, F6`, risk: "Medium", runner: "Claude", route: "deep",
  writer: "", agentStatus: "claude: PR ready", attempts: 1, branch: "eng-1-x", updated: "2026-12-29T17:55:00Z",
}
const EMPTY: Row = {
  status: "Backlog", pr: null, prStatus: "", checks: "", spec: null, specRevision: "", risk: null,
  runner: null, route: null, writer: "", agentStatus: "", attempts: null, branch: "", updated: null,
}

const TYPES: Record<string, string> = {
  status: "status", pr: "url", spec: "url", risk: "select", runner: "select", route: "select",
  attempts: "number", updated: "last_edited_time",
}
const binding = {
  status: "success", type: "available",
  getPropertyByKey: (key: string) => ({ id: key, type: TYPES[key] ?? "rich_text" }),
} as unknown as Binding

const page = (row: Row, restricted?: string): PageRead => ({
  type: "data",
  getPropertyById: (id) => {
    const type = TYPES[id] ?? "rich_text"
    const v = row[id as keyof Row]
    const field = { rich_text: "richText", last_edited_time: "lastEditedTime" }[type] ?? type
    const value =
      type === "rich_text" ? (v ? [{ plainText: String(v) }] : [])
      : type === "select" || type === "status" ? (v ? { name: v } : null)
      : v
    return (id === restricted
      ? { id, type, restricted: true, [field]: null }
      : { id, type, [field]: value }) as never
  },
})

const html = (over: Partial<Row> = {}, base = T) =>
  renderToStaticMarkup(createElement(Header, { view: headerView(binding, page({ ...base, ...over }), NOW) }))
const unescape = (s: string) =>
  s.replace(/<[^>]*>/g, "").replaceAll("&quot;", '"').replaceAll("&#x27;", "'").replaceAll("&amp;", "&")

function read(markup: string) {
  const rows = [...markup.matchAll(/<div class="row"( data-passed="true")?><dt>(.*?)<\/dt><dd>(.*?)<\/dd><\/div>/g)]
  return {
    verdict: unescape(markup.match(/<p class="verdict">(.*?)<\/p>/)?.[1] ?? ""),
    unread: /The PR status could not be read\./.test(markup),
    rows: Object.fromEntries(rows.map((r) => [r[2], unescape(r[3])])),
    passed: rows.filter((r) => r[1]).map((r) => r[2]),
    dimmed: /class="evidence" data-dimmed="true"/.test(markup),
    markup,
  }
}
const show = (over: Partial<Row> = {}, base = T) => read(html(over, base))
const EVIDENCE = ["Pull request", "Spec", "Checks", "CI", "Review", "Risk"]

describe("F7: each evidence row follows only its own properties", () => {
  it("shows every fact of T", () => {
    const { rows, passed, dimmed } = show()
    assert.equal(rows["Pull request"], "#46 at 1a2b3c4, read 3h ago")
    assert.equal(rows.Spec, "F1, F2, F3, F4, F5, F6 at 69d0539")
    assert.equal(rows.Checks, "6/6 at 1a2b3c4")
    assert.equal(rows.CI, "Passed")
    assert.equal(rows.Review, "Passed, no open threads")
    assert.equal(rows.Risk, "Estimate: Medium. Changed files: eligible")
    assert.deepEqual(passed, ["Checks", "CI", "Review"])
    assert.equal(dimmed, false)
  })

  const changes: [string, Partial<Row>, string[]][] = [
    ["PR", { pr: "https://github.com/other/r/pull/46" }, ["Pull request"]],
    ["Spec", { spec: SPEC.replace("ENG-17", "ENG-18") }, ["Spec"]],
    ["Spec revision", { specRevision: `${PIN}: F1` }, ["Spec"]],
    ["Checks", { checks: "5/6 at 1a2b3c4; failed: F2" }, ["Checks"]],
    ["Risk", { risk: "High" }, ["Risk"]],
    ["head", { prStatus: line({ head: "9f8e7d6" }) }, ["Pull request", "Checks"]],
    ["checked", { prStatus: line({ checked: "2026-12-29T17:00Z" }) }, ["Pull request"]],
    ["ci", { prStatus: line({ ci: "failed" }) }, ["CI"]],
    ["review", { prStatus: line({ review: "missing" }) }, ["Review"]],
    ["threads", { prStatus: line({ threads: "2" }) }, ["Review"]],
    ["risk", { prStatus: line({ risk: "needs-owner" }) }, ["Risk"]],
    ["fixes", { prStatus: line({ fixes: "2/2" }) }, []],
    ["policy", { prStatus: line({ policy: "hold" }) }, []],
    ["next", { prStatus: line({ next: "fix", reason: "ci-failed" }) }, []],
    ["Status", { status: "Rework" }, []],
    ["Agent status", { agentStatus: "claude: x" }, []],
    ["Attempts", { attempts: 3 }, []],
    ["Route", { route: "standard" }, []],
    ["Branch", { branch: "eng-2-y" }, []],
    ["Updated", { updated: "2026-12-29T10:00:00Z" }, []],
  ]
  // Compared as markup, so a changed link or a changed style counts too.
  const rowMarkup = (markup: string) =>
    Object.fromEntries([...markup.matchAll(/<div class="row".*?<dt>(.*?)<\/dt>.*?<\/div>/g)].map((r) => [r[1], r[0]]))
  for (const [name, over, expected] of changes)
    it(`${name} changes ${expected.join(" and ") || "no evidence row"}`, () => {
      const before = rowMarkup(html())
      const after = rowMarkup(html(over))
      assert.deepEqual(EVIDENCE.filter((r) => before[r] !== after[r]), expected)
    })

  it("names each state of CI and of the review", () => {
    for (const [ci, word] of [["passed", "Passed"], ["failed", "Failed"], ["pending", "Pending"], ["missing", "Missing"], ["unknown", "Unknown"]]) {
      const { rows, passed } = show({ prStatus: line({ ci }) })
      assert.equal(rows.CI, word)
      assert.equal(passed.includes("CI"), ci === "passed")
    }
    for (const [review, word] of [["passed", "Passed"], ["running", "Running"], ["missing", "Missing"], ["errored", "Errored"]]) {
      const { rows, passed } = show({ prStatus: line({ review, threads: "1" }) })
      assert.equal(rows.Review, `${word}, 1 open thread`)
      assert.equal(passed.includes("Review"), false)
    }
  })

  it("links the pull request and the spec, and only to GitHub", () => {
    assert.deepEqual([...html().matchAll(/href="(.*?)"/g)].map((m) => m[1]), [PR, SPEC])
    const other = html({ pr: "https://example.com/pull/46", spec: "https://github.com.example.com/x" })
    assert.doesNotMatch(other, /href=/)
  })
})

describe("F8: the verdict", () => {
  const hold = { next: "hold", policy: "hold", reason: "uncovered: F7; owner-decision: R1" }
  const human = { next: "needs-human", policy: "needs-human", reason: "workflow: docs/playbooks/tracker.md" }
  const mark = "claude: PR ready (In Review at 1a2b3c4)"
  const closed = "Closed. The facts below are the last ones read before that."
  const busy = "An agent is working on this. The facts below are from before its run."
  const maybe = "An agent may be working on this. The facts below may be from before its run."
  const ready = "CI and the review passed. Ready for your merge decision."
  const cases: [string, Partial<Row>, string][] = [
    ["Done", { status: "Done", pr: null, prStatus: "" }, closed],
    ["Canceled, with a writer", { status: "Canceled", writer: "claude / 1" }, closed],
    ["Duplicate", { status: "Duplicate" }, closed],
    ["no PR, with a writer", { pr: null, prStatus: "", writer: "claude / 1" }, "No pull request yet."],
    ["no PR status, with a writer", { prStatus: "", writer: "claude / 1" }, "Not read yet. The dispatcher fills this in on its next run."],
    ["a writer", { writer: "claude / 1" }, busy],
    ["a writer on a Codex ticket", { writer: "codex / 1", runner: "Codex", status: "Rework" }, busy],
    ["Codex in Rework", { runner: "Codex", status: "Rework" }, maybe],
    ["merged", { status: "Merging", prStatus: line({ next: "closed", policy: "none", reason: "merged" }) }, "Merged."],
    ["closed", { prStatus: line({ next: "closed", policy: "none", reason: "closed" }) }, "Closed without a merge."],
    ["merge-ready", {}, ready],
    ["hold, finished", { prStatus: line(hold), agentStatus: mark }, `Finished. Before merging, inspect or decide: ${hold.reason}`],
    ["needs-human, finished", { prStatus: line(human), agentStatus: mark }, `Finished. Before merging, inspect or decide: ${human.reason}`],
    ["needs-human", { prStatus: line(human), status: "In Progress", agentStatus: mark }, `Stuck. It needs you: ${human.reason}`],
    ["needs-human, mark for another head", { prStatus: line({ ...human, head: "9f8e7d6" }), agentStatus: mark }, `Stuck. It needs you: ${human.reason}`],
    ["hold", { prStatus: line(hold), status: "In Progress" }, `On hold: ${hold.reason}`],
    ["hold, mark for another head", { prStatus: line({ ...hold, head: "9f8e7d6" }), agentStatus: mark }, `On hold: ${hold.reason}`],
    ["hold by policy, next is wait", { prStatus: line({ ...hold, next: "wait", reason: "ci-pending" }), agentStatus: mark }, "Waiting: ci-pending"],
    ["fix", { prStatus: line({ next: "fix", reason: "ci-failed" }) }, "Needs a fix: ci-failed"],
    ["wait", { prStatus: line({ next: "wait", reason: "review-running" }) }, "Waiting: review-running"],
    ["verify", { prStatus: line({ next: "verify", reason: "review-missing" }) }, "Needs another check: review-missing"],
  ]
  for (const [name, over, sentence] of cases)
    it(name, () => assert.equal(show(over).verdict, sentence))
})

describe("F9: the run panel", () => {
  it("counts fix rounds, not attempts", () => {
    for (const [attempts, rounds] of [[null, 0], [0, 0], [1, 0], [3, 2]] as const)
      assert.equal(show({ attempts }).rows["Fix rounds"], `${rounds} of 2`)
  })
  it("names the holder, or says that there is none", () => {
    assert.equal(show({ writer: "claude / 42" }).rows["Held by"], "claude / 42")
    assert.equal(show().rows["Held by"], "No agent holds this ticket")
  })
  it("shows runner, route, agent line, branch and last edit", () => {
    const { rows } = show()
    assert.equal(rows.Runner, "Claude, deep")
    assert.equal(rows.Agent, "claude: PR ready")
    assert.equal(rows.Branch, "eng-1-x")
    assert.equal(rows["Last edit"], "5m ago")
  })
})

describe("F15: a tally for an older commit", () => {
  it("is marked and never looks passed", () => {
    const { rows, passed } = show({ prStatus: line({ head: "9f8e7d6" }) })
    assert.equal(rows.Checks, "6/6, for an older commit, 1a2b3c4")
    assert.ok(!passed.includes("Checks"))
  })
  it("a tally with an id that did not pass is not styled as passed", () => {
    const { rows, passed } = show({ checks: "5/6 at 1a2b3c4; owner: F6" })
    assert.equal(rows.Checks, "5/6 at 1a2b3c4; owner: F6")
    assert.ok(!passed.includes("Checks"))
  })
  it("a tally with no head to compare with is not styled as passed", () => {
    for (const prStatus of ["", "hello", line({ head: "unknown" })])
      assert.ok(!show({ prStatus }).passed.includes("Checks"))
  })
})

describe("F16 and F24: during a run", () => {
  const maybe = "An agent may be working on this. The facts below may be from before its run."
  const ready = "CI and the review passed. Ready for your merge decision."
  const during = (over: Partial<Row>) => {
    const { dimmed, passed, markup } = show(over)
    assert.equal(dimmed, true)
    assert.deepEqual(passed, [])
    assert.doesNotMatch(markup, /Ready for your merge decision|<button/)
  }
  it("F16: a filled Writer hides the last verdict and dims the evidence", () => {
    during({ writer: "claude / 42", status: "In Progress" })
    during({ writer: "claude / 42", prStatus: "hello" })
  })
  for (const runner of ["Codex", "Local", null])
    it(`F24: Runner ${runner ?? "empty"} with no Writer`, () => {
      for (const status of ["Rework", "In Progress"]) {
        assert.equal(show({ runner, status }).verdict, maybe)
        during({ runner, status })
      }
      const review = show({ runner, status: "In Review" })
      assert.equal(review.verdict, ready)
      assert.equal(review.dimmed, false)
      assert.deepEqual(review.passed, ["Checks", "CI", "Review"])
    })
  it("F24: a Claude ticket in In Progress with no Writer is not dimmed", () => {
    const { verdict, dimmed, passed } = show({ status: "In Progress" })
    assert.equal(verdict, ready)
    assert.equal(dimmed, false)
    assert.deepEqual(passed, ["Checks", "CI", "Review"])
  })
})

describe("F17: empty values", () => {
  it("a new Backlog ticket has only the Spec row", () => {
    const { verdict, rows } = show({}, EMPTY)
    assert.equal(verdict, "No pull request yet.")
    assert.deepEqual(EVIDENCE.filter((r) => r in rows), ["Spec"])
    assert.equal(rows.Spec, "No spec pinned")
  })
  it("a ticket with only a PR has not been read", () => {
    const { verdict, rows, passed } = show({ pr: PR }, EMPTY)
    assert.equal(verdict, "Not read yet. The dispatcher fills this in on its next run.")
    assert.equal(rows["Pull request"], "#46")
    for (const name of ["Checks", "CI", "Review"]) assert.equal(rows[name], "None yet")
    assert.equal(rows.Risk, "Estimate: none yet. Changed files: none yet")
    assert.deepEqual(passed, [])
  })
  it("T with Checks empty says so", () => {
    const { rows, passed } = show({ checks: "" })
    assert.equal(rows.Checks, "None yet")
    assert.deepEqual(passed, ["CI", "Review"])
  })
})

describe("F18: a PR status that cannot be used", () => {
  const bad: [string, string][] = [
    ["is not the form", "hello"],
    ["lacks next", line().replace(/ next=\S+/, "")],
    ["is for another pull request", line({ pr: "45" })],
    ["has a next step nobody defined", line({ next: "ship" })],
  ]
  for (const [name, prStatus] of bad)
    it(name, () => {
      const { unread, verdict, rows, passed, markup } = show({ prStatus })
      assert.ok(unread)
      assert.equal(verdict, "")
      assert.ok(unescape(markup).includes(prStatus), "the raw text")
      assert.equal(rows.CI, "Unknown")
      assert.equal(rows.Review, "Unknown")
      assert.equal(rows["Pull request"], "#46")
      assert.deepEqual(passed, [])
    })
})

describe("F22: the other columns", () => {
  it("names every column that is not connected, and shows no verdict", () => {
    const partial = {
      status: "success", type: "available",
      getPropertyByKey: (key: string) => (["checks", "writer"].includes(key) ? null : { id: key }),
    } as unknown as Binding
    const markup = renderToStaticMarkup(createElement(Header, { view: headerView(partial, page(T), NOW) }))
    assert.match(markup, /Writer, Checks|Checks, Writer/)
    assert.equal(read(markup).verdict, "")
  })
  it("does not show a value the viewer cannot read as an empty one", () => {
    const markup = renderToStaticMarkup(createElement(Header, { view: headerView(binding, page(T, "pr"), NOW) }))
    assert.match(markup, /This ticket cannot be read\./)
  })
})

describe("F23 and F25: what the header may do", () => {
  type Declared = {
    key: string
    config: { manifest: { grants: unknown; dataSources: { tickets: { properties: Record<string, { name: string }> } } } }
  }
  const declared = (worker.manifest.capabilities as unknown as Declared[]).find((c) => c.key === "ticketHeader")!

  it("F25: asks for read on Tickets and for github.com, and nothing else", () => {
    assert.deepEqual(declared.config.manifest.grants, [
      { action: "page.read", resource: "data_source:tickets" },
      { action: "network.fetch", resource: "https://github.com" },
    ])
  })
  it("declares exactly the columns it reads", () => {
    const names = Object.entries(declared.config.manifest.dataSources.tickets.properties).map(([k, p]) => [k, p.name])
    assert.deepEqual(Object.fromEntries(names), { ...COLUMNS, activity: ACTIVITY })
  })
  it("F23: has no call that writes or fetches, and no button", () => {
    const dir = new URL("../blocks/ticket-header/src/", import.meta.url)
    const source = readdirSync(dir).map((f) => readFileSync(new URL(f, dir), "utf8")).join("\n")
    assert.doesNotMatch(source, /\.update\(|updatePage|createPage|\.create\(|fetch\(|XMLHttpRequest|api\.github|<button|<form|<input/)
    for (const status of ["Backlog", "In Progress", "Rework", "In Review", "Done"])
      assert.doesNotMatch(html({ status }), /<button|<form|<input/)
  })
})
