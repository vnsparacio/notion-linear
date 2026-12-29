// The trial panel must not report a pass that the trial did not give. Deleted
// with it.
import assert from "node:assert/strict"
import { test } from "node:test"
import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import type { Ticket } from "../blocks/control-room/src/model.ts"
import { ProjectTrial } from "../blocks/control-room/src/ProjectTrial.tsx"

const tickets = [{ project: "a" }, { project: "a" }, { project: "b" }, { project: "" }] as Ticket[]
const ready = (names: [string, string][]) => ({ phase: "ready" as const, rows: new Map(names) })
const words = (over: Partial<Parameters<typeof ProjectTrial>[0]> = {}) =>
  renderToStaticMarkup(
    createElement(ProjectTrial, { load: ready([["a", "Alpha"], ["b", "Beta"]]), projectMapped: true, tickets, ...over })
  ).replace(/<[^>]*>/g, "")

test("trial: MATCH only when every linked ticket has a project row", () => {
  assert.match(words(), /Relation ids: 3 of 3 match a project row\. MATCH/)
  assert.match(words(), /Tickets: Alpha 2, Beta 1, No project 1\./)
  assert.match(words({ load: ready([["a", "Alpha"]]) }), /2 of 3 match a project row\. MISMATCH/)
  assert.match(words({ load: ready([]) }), /0 of 3 match a project row\. MISMATCH/)
  assert.match(words({ tickets: [tickets[3]] }), /NOTHING TO MATCH/)
})

test("trial: no verdict while Projects or Project is not connected, and an error is shown", () => {
  for (const html of [words({ load: { phase: "not_bound" } }), words({ projectMapped: false })])
    assert.doesNotMatch(html, /MATCH/)
  assert.match(words({ load: { phase: "error", message: "grant_required" } }), /Projects: error: grant_required/)
})
