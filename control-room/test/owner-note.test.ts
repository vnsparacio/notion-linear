// Answer and Send to rework on the Now view (specs/ENG-16, F1 to F6 and F13 to
// F17). Every write goes to a fake row store: no test touches Notion.
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { test } from "node:test"
import { createElement, useState, type ReactElement, type ReactNode } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { BulkLock } from "../blocks/control-room/src/bulk.ts"
import { ControlRoom } from "../blocks/control-room/src/ControlRoom.tsx"
import { readLoad } from "../blocks/control-room/src/load.ts"
import type { Ticket } from "../blocks/control-room/src/model.ts"
import { NoteDesk } from "../blocks/control-room/src/note.ts"
import { readTicket, REQUIRED } from "../blocks/control-room/src/notion.ts"
import { NowSelected } from "../blocks/control-room/src/Tabs.tsx"

const CHANGED = "This ticket changed since you opened it. Read it again before you send."
const UNCONFIRMED = "Could not confirm the save. Check the ticket before you try again."
const MAP = "Map Owner note in Data access to answer here."
const ASKS = "claude: blocked: keep the old column or drop it?"
const NOTE = 'Keep it, as "legacy".\n\nThen follow work-ticket.md for the rest.'

const rich = (s: string) => ({ type: "rich_text", richText: s ? [{ plainText: s }] : [] })
const status = (name: string) => ({ type: "status", status: { name } })
const select = (name: string) => ({ type: "select", select: name ? { name } : null })
const flag = (checkbox: boolean) => ({ type: "checkbox", checkbox })
type Values = Record<string, any>

function row(key: string, over: Values): Values {
  return {
    title: { type: "title", title: [{ plainText: `Title of ${key}` }] },
    ticketId: { type: "unique_id", uniqueId: key },
    status: status("In Progress"),
    authorized: flag(true),
    runner: select("Claude"),
    route: select("deep"),
    agentStatus: rich(""),
    agentBlocked: flag(false),
    attempts: { type: "number", number: 1 },
    pr: { type: "url", url: null },
    ownerNote: rich(""),
    ...over,
  }
}
const link = { type: "url", url: "https://github.com/example/example/pull/2" }

type Reply = "apply" | "timeout after applying" | "timeout, not applied" | "throw"

/** Applies one update at a time, whole or not at all. */
class Store {
  rows: Record<string, Values> = {
    T1: row("T1", { agentStatus: rich(ASKS), agentBlocked: flag(true) }),
    T2: row("T2", { status: status("In Review"), pr: link, agentStatus: rich("claude: PR ready") }),
    T3: row("T3", {
      agentStatus: rich("claude: PR ready, blocked: resolve the threads"),
      agentBlocked: flag(true),
      pr: link,
    }),
  }
  updates: { id: string; properties: Values }[] = []
  refuse = ""
  reply: Reply = "apply"
  /** Runs once, just before the next page read. */
  beforeRead: (() => void) | null = null

  data(id: string) {
    const values = structuredClone(this.rows[id])
    return { lastEditedTime: null, inTrash: false, getPropertyByKey: (k: string) => values[k] ?? null }
  }
  tickets() {
    return Object.keys(this.rows).map((id) => readTicket(id, this.data(id) as never)!)
  }
  pages() {
    const page = (id: string) => ({
      get: async () => {
        this.beforeRead?.()
        this.beforeRead = null
        return { status: "success", data: this.data(id) }
      },
      updateByKey: async ({ properties }: { properties: Values }) => {
        this.updates.push({ id, properties })
        if (this.refuse && this.refuse in properties)
          return { status: "error", error: { code: "permission_denied", message: `No access to ${this.refuse}.` } }
        if (this.reply !== "timeout, not applied" && this.reply !== "throw")
          Object.assign(this.rows[id], structuredClone(properties))
        if (this.reply === "throw") throw new Error("gone")
        if (this.reply === "apply") return { status: "success" }
        return { status: "error", error: { code: "request_timeout", message: "No result." } }
      },
    })
    return new Map(Object.keys(this.rows).map((id) => [id, page(id) as never]))
  }
}

type Props = {
  children?: ReactNode
  className?: string
  disabled?: boolean
  value?: string
  onChange?: (event: unknown) => void
  onClick?: () => void
  onKeyDown?: (event: unknown) => void
}
type Element = ReactElement<Props>

/** Every element in the tree, with the function components opened up. */
function all(node: ReactNode): Element[] {
  if (Array.isArray(node)) return node.flatMap(all)
  if (!node || typeof node !== "object" || !("props" in node)) return []
  const element = node as Element
  if (typeof element.type === "function")
    return all((element.type as (p: Props) => ReactNode)(element.props))
  return [element, ...all(element.props.children)]
}
function text(node: ReactNode): string {
  if (Array.isArray(node)) return node.map(text).join("")
  if (typeof node === "string" || typeof node === "number") return String(node)
  if (!node || typeof node !== "object" || !("props" in node)) return ""
  const element = node as Element
  if (typeof element.type === "function")
    return text((element.type as (p: Props) => ReactNode)(element.props))
  return text(element.props.children)
}

function look(root: Element) {
  const elements = all(root)
  const forms = elements.filter((e) => e.props.className === "gate note-form")
  const buttonsIn = (e: Element) => all(e).filter((b) => b.type === "button")
  const within = (e: Element | undefined, label: string) => e && buttonsIn(e).find((b) => text(b) === label)
  const li = (key: string, className: RegExp) =>
    elements.find(
      (e) => e.type === "li" && className.test(e.props.className ?? "") && text(e).includes(`Title of ${key}`)
    )
  const line = (key: string) => {
    const found = li(key, /^row/)
    return found && all(found).find((e) => e.props.className === "line")
  }
  return {
    root,
    text: text(root),
    form: forms[0],
    forms,
    box: forms[0] && all(forms[0]).find((e) => e.type === "textarea"),
    inForm: (label: string) => within(forms[0], label),
    row: (key: string) => li(key, /^row/),
    actions: (key: string) => {
      const found = line(key)
      return found ? buttonsIn(found).map(text).filter((label) => !label.startsWith("Title")) : null
    },
    inRow: (key: string, label: string) => within(line(key), label),
    aside: text(elements.find((e) => e.type === "aside")!),
  }
}
type Look = ReturnType<typeof look>
type Step = (now: Look) => void

/** The view over one store. The desk outlives a render, as the view does in Notion. */
class Scene {
  constructor(
    readonly store = new Store(),
    readonly options: { mapped?: boolean; readOnly?: boolean; tab?: boolean } = {}
  ) {}
  lock = new BulkLock()
  desk = new NoteDesk(this.lock)

  /** Runs the steps in one render, waits for what they started, and looks again. */
  async do(...steps: Step[]) {
    this.render(steps)
    await new Promise((resolve) => setTimeout(resolve, 10))
    return this.render([])
  }
  render(steps: Step[]) {
    let done = 0
    let seen: Look | undefined
    const scene = this
    function Probe() {
      const [, redraw] = useState(0)
      const root = ControlRoom({
        tickets: scene.store.tickets(),
        pages: scene.store.pages(),
        readOnly: scene.options.readOnly ?? false,
        ownerNoteMapped: scene.options.mapped ?? true,
        desk: scene.desk,
      }) as Element
      seen = look(root)
      if (done < steps.length) {
        steps[done++](seen)
        redraw(done)
      }
      return root
    }
    renderToStaticMarkup(
      createElement(NowSelected.Provider, { value: this.options.tab ?? true }, createElement(Probe))
    )
    assert.equal(done, steps.length)
    return seen!
  }
}

const press =
  (label: string, key = ""): Step =>
  (now) => {
    const button = key ? now.inRow(key, label) : now.inForm(label)
    assert.ok(button, `no button "${label}"`)
    // As a browser does: a disabled button takes no click.
    if (!button.props.disabled) button.props.onClick?.()
  }
const type =
  (value: string): Step =>
  (now) => {
    assert.ok(now.box, "no text box")
    now.box.props.onChange?.({ target: { value }, currentTarget: { value } })
  }
const event = (key: string, inside = false) => ({
  key,
  metaKey: false,
  ctrlKey: false,
  altKey: false,
  stopped: false,
  prevented: false,
  target: { closest: () => (inside ? {} : null) },
  preventDefault() {
    this.prevented = true
  },
  stopPropagation() {
    this.stopped = true
  },
})
const key =
  (name: string): Step =>
  (now) =>
    now.root.props.onKeyDown?.(event(name))

const answer = (note = NOTE) => [press("Answer", "T1"), type(note), press("Send answer")]
const rework = (note: string) => [
  press("Send to rework", "T2"),
  type(note),
  press(note ? "Send to rework" : "Send to rework without a note"),
]

test("F1: an answer is one update of the note and the release, and the ticket is under Running", async () => {
  const scene = new Scene()
  const before = structuredClone(scene.store.rows.T1)
  const view = await scene.do(...answer())
  assert.deepEqual(scene.store.updates, [
    {
      id: "T1",
      properties: {
        ownerNote: { type: "rich_text", richText: [{ plainText: NOTE }] },
        agentBlocked: { type: "checkbox", checkbox: false },
      },
    },
  ])
  assert.deepEqual(scene.store.rows.T1.status, before.status)
  assert.deepEqual(scene.store.rows.T1.agentStatus, before.agentStatus)
  assert.equal(view.row("T1"), undefined)
  assert.equal(view.form, undefined)
  assert.ok(view.aside.includes("Title of T1Answered, waiting for a worker"))
})

test("F1: once a worker writes its own line, the ticket no longer reads as answered", async () => {
  const scene = new Scene()
  await scene.do(...answer())
  scene.store.rows.T1.agentStatus = rich("claude: picked up from Workpad")
  assert.ok(!scene.render([]).aside.includes("Answered"))
})

for (const refused of ["ownerNote", "agentBlocked"])
  test(`F2: refused over ${refused}, an answer changes nothing and keeps the text`, async () => {
    const scene = new Scene()
    scene.store.refuse = refused
    const before = structuredClone(scene.store.rows)
    const view = await scene.do(...answer())
    assert.deepEqual(scene.store.rows, before)
    assert.equal(scene.store.updates.length, 1)
    assert.ok(text(view.form).includes(`Not saved. No access to ${refused}.`))
    assert.equal(view.box?.props.value, NOTE)
    assert.equal(view.inForm("Send answer")?.props.disabled, false)
  })

test("F3: a rework with a note is one update of the note and the status, and is under Up next", async () => {
  const scene = new Scene()
  const before = structuredClone(scene.store.rows.T2)
  const view = await scene.do(...rework(NOTE))
  assert.deepEqual(scene.store.updates, [
    {
      id: "T2",
      properties: {
        ownerNote: { type: "rich_text", richText: [{ plainText: NOTE }] },
        status: { type: "status", status: { name: "Rework" } },
      },
    },
  ])
  assert.deepEqual(scene.store.rows.T2.agentBlocked, before.agentBlocked)
  assert.deepEqual(scene.store.rows.T2.attempts, before.attempts)
  assert.ok(view.aside.slice(view.aside.indexOf("Up next")).includes("Title of T2"))
  assert.equal(view.row("T2"), undefined)
})

for (const refused of ["ownerNote", "status"])
  test(`F4: refused over ${refused}, a rework changes nothing and keeps the text`, async () => {
    const scene = new Scene()
    scene.store.refuse = refused
    const before = structuredClone(scene.store.rows)
    const view = await scene.do(...rework(NOTE))
    assert.deepEqual(scene.store.rows, before)
    assert.equal(scene.store.updates.length, 1)
    assert.ok(text(view.form).includes(`Not saved. No access to ${refused}.`))
    assert.equal(view.box?.props.value, NOTE)
  })

const ROUNDS = "Both fix rounds are used, so no worker will start."

test("F5: each row offers only the actions that lead somewhere", () => {
  const view = new Scene().render([])
  assert.deepEqual(view.actions("T1"), ["Answer", "Open ticket"])
  assert.deepEqual(view.actions("T2"), ["Send to rework", "Open PR to merge"])
  assert.deepEqual(view.actions("T3"), ["Send to rework", "Open ticket"])
})

test("F5: a blocked ticket with a pull request of its own offers both; a merge row without one, neither", () => {
  const scene = new Scene()
  scene.store.rows.T1.pr = link
  scene.store.rows.T2.pr = { type: "url", url: null }
  const view = scene.render([])
  assert.deepEqual(view.actions("T1"), ["Answer", "Send to rework", "Open ticket"])
  assert.deepEqual(view.actions("T2"), ["Open ticket"])
})

test("F5: with both fix rounds used, rework warns and still works", async () => {
  const scene = new Scene()
  assert.ok(!text((await scene.do(press("Send to rework", "T2"))).form).includes(ROUNDS))
  scene.store.rows.T2.attempts = { type: "number", number: 3 }
  assert.ok(text(scene.render([]).form).includes(ROUNDS))
  await scene.do(type("x"), press("Send to rework"))
  assert.equal(scene.store.rows.T2.status.status.name, "Rework")
})

test("F5: Enter answers, or opens the ticket where Answer is not offered; R sends to rework", async () => {
  assert.ok((await new Scene().do(key("Enter"))).inForm("Send answer"))
  // T1, T3, T2 is the order on screen.
  assert.equal((await new Scene().do(key("j"), key("Enter"))).form, undefined)
  assert.equal((await new Scene().do(key("r"))).form, undefined)
  assert.ok((await new Scene().do(key("j"), key("r"))).inForm("Send to rework without a note"))
  assert.ok((await new Scene().do(key("j"), key("j"), key("R"))).inForm("Send to rework without a note"))
})

test("F5: in the text box keys only type, and Esc closes the form", async () => {
  const scene = new Scene()
  const typed = ["r", "j", "Enter", " ", "a"].map((name) => event(name, true))
  await scene.do(press("Answer", "T1"), type("a"), ({ root }) =>
    typed.forEach((e) => root.props.onKeyDown?.(e))
  )
  assert.ok(typed.every((e) => !e.prevented))
  const view = scene.render([])
  assert.equal(view.box?.props.value, "a")
  const esc = event("Escape", true)
  const after = await scene.do(({ form }) => form.props.onKeyDown?.(esc))
  assert.equal(after.form, undefined)
  assert.ok(esc.stopped)
  assert.deepEqual(scene.store.updates, [])
})

test("F6: an empty note is still written, in the same update as Rework", async () => {
  const scene = new Scene()
  scene.store.rows.T2.ownerNote = rich("An older note.")
  await scene.do(...rework(""))
  assert.deepEqual(scene.store.updates, [
    {
      id: "T2",
      properties: {
        ownerNote: { type: "rich_text", richText: [] },
        status: { type: "status", status: { name: "Rework" } },
      },
    },
  ])
})

test("F13: a timeout after the update arrived counts as saved, with one update", async () => {
  for (const steps of [answer(), rework(NOTE), rework("")]) {
    const scene = new Scene()
    scene.store.reply = "timeout after applying"
    const view = await scene.do(...steps)
    assert.equal(scene.store.updates.length, 1)
    assert.equal(view.form, undefined)
    assert.ok(!view.text.includes("Could not confirm"))
  }
})

test("F13: a timeout with nothing saved says so, keeps the text and sends nothing again", async () => {
  for (const reply of ["timeout, not applied", "throw"] as const)
    for (const steps of [answer(), rework(NOTE)]) {
      const scene = new Scene()
      scene.store.reply = reply
      const view = await scene.do(...steps)
      assert.equal(scene.store.updates.length, 1)
      assert.ok(text(view.form).includes(UNCONFIRMED))
      assert.equal(view.box?.props.value, NOTE)
    }
})

test("F13: half of the update is not a save", async () => {
  const scene = new Scene()
  scene.store.reply = "timeout, not applied"
  scene.store.beforeRead = () => {
    // The read before the write; the next one is the read after it.
    scene.store.beforeRead = () => (scene.store.rows.T1.agentBlocked = flag(false))
  }
  // The store clears beforeRead after running it, so set it again from a timer.
  const again = scene.store.beforeRead
  scene.store.beforeRead = () => {
    queueMicrotask(again)
  }
  const view = await scene.do(...answer())
  assert.ok(view.text.includes(UNCONFIRMED))
  assert.equal(view.box?.props.value, NOTE)
})

const changes: [string, string, Step[], (rows: Store["rows"]) => void][] = [
  ["asks something else", "Send answer", answer().slice(0, 2), (r) => (r.T1.agentStatus = rich("claude: blocked: which name?"))],
  ["is no longer blocked", "Send answer", answer().slice(0, 2), (r) => (r.T1.agentBlocked = flag(false))],
  ["has a new note", "Send answer", answer().slice(0, 2), (r) => (r.T1.ownerNote = rich("Drop it."))],
  ["was merged", "Send to rework", rework(NOTE).slice(0, 2), (r) => (r.T2.status = status("Done"))],
]
for (const [what, send, opened, change] of changes) {
  test(`F14: a ticket that ${what} is not written, once the screen shows it`, async () => {
    const scene = new Scene()
    await scene.do(...opened)
    change(scene.store.rows)
    const view = await scene.do(press(send))
    assert.deepEqual(scene.store.updates, [])
    assert.ok(text(view.form).includes(CHANGED))
    assert.equal(view.box?.props.value, NOTE)
  })
  test(`F14: a ticket that ${what} is not written, before the screen shows it`, async () => {
    const scene = new Scene()
    scene.store.beforeRead = () => change(scene.store.rows)
    const view = await scene.do(...opened, press(send))
    assert.deepEqual(scene.store.updates, [])
    assert.ok(text(view.form).includes(CHANGED))
    assert.equal(view.box?.props.value, NOTE)
  })
}

test("F14: after the owner reads the new question, the same text can be sent", async () => {
  const scene = new Scene()
  await scene.do(...answer().slice(0, 2))
  scene.store.rows.T1.agentStatus = rich("claude: blocked: which name?")
  await scene.do(press("Send answer"))
  await scene.do(press("Send answer"))
  assert.equal(scene.store.updates.length, 1)
})

test("F14: a merged ticket stays unsent however often the button is pressed", async () => {
  const scene = new Scene()
  await scene.do(...rework(NOTE).slice(0, 2))
  scene.store.rows.T2.status = status("Done")
  for (let i = 0; i < 3; i++) await scene.do(press("Send to rework"))
  assert.deepEqual(scene.store.updates, [])
})

test("F15: the form opens with the unread note", async () => {
  const scene = new Scene()
  scene.store.rows.T1.ownerNote = rich("Drop it.")
  assert.equal((await scene.do(press("Answer", "T1"))).box?.props.value, "Drop it.")
})

test("F15: a note that arrives while the form is open is shown, not hidden", async () => {
  const scene = new Scene()
  await scene.do(press("Answer", "T1"), type("mine"))
  scene.store.rows.T1.ownerNote = rich("Drop it.")
  const view = scene.render([])
  assert.ok(text(view.form).includes("Drop it."))
  assert.equal(view.box?.props.value, "mine")
})

const ticket = (over: Partial<Ticket>) => ({ ...new Store().tickets()[0], agentBlocked: false, ...over })

test("F16: without the column neither action is offered, and the row says what to map", async () => {
  const scene = new Scene(new Store(), { mapped: false })
  const view = await scene.do(key("r"), key("Enter"))
  assert.equal(view.form, undefined)
  assert.deepEqual(view.actions("T1"), ["Open ticket"])
  assert.deepEqual(view.actions("T2"), ["Open PR to merge"])
  assert.deepEqual(view.actions("T3"), ["Open ticket"])
  for (const id of ["T1", "T2", "T3"]) assert.ok(text(view.row(id)).includes(MAP), id)
  assert.ok(!new Scene().render([]).text.includes(MAP))
})

test("F16: without the column the block still loads, authorizes and triages", async () => {
  assert.ok(!("ownerNote" in REQUIRED))
  const binding = { status: "success", type: "available", getPropertyByKey: (k: string) => (k === "ownerNote" ? null : {}) }
  const result = { status: "success", items: [], hasMore: false }
  assert.equal(readLoad(binding as never, result as never, REQUIRED, []).phase, "ready")

  const store = new Store()
  store.rows = {
    T4: row("T4", { status: status("Backlog"), authorized: flag(false) }),
    T5: row("T5", { status: status("Triage"), authorized: flag(false) }),
  }
  for (const r of Object.values(store.rows)) delete r.ownerNote
  const scene = new Scene(store, { mapped: false })
  await scene.do(key("a"), key("Enter"))
  await scene.do(key("1"))
  assert.deepEqual(store.updates.map((u) => [u.id, u.properties.status.status.name]), [
    ["T4", "Ready for Agent"],
    ["T5", "Backlog"],
  ])
})

test("F16: the manifest asks for the column", () => {
  const manifest = readFileSync(new URL("../src/index.ts", import.meta.url), "utf8")
  assert.match(manifest, /ownerNote: \{ name: "Owner note", type: "rich_text" \}/)
})

test("F17: an answer of only spaces cannot be sent", async () => {
  for (const blank of ["", "  \n "]) {
    const scene = new Scene()
    const view = await scene.do(press("Answer", "T1"), type(blank), press("Send answer"))
    assert.equal(view.inForm("Send answer")?.props.disabled, true)
    // Past the button too.
    await scene.do(({ inForm }) => inForm("Send answer")?.props.onClick?.())
    assert.deepEqual(scene.store.updates, [])
    assert.ok(view.form)
  }
})

test("while a bulk authorize writes, no note is sent; while a note is sent, no bulk run starts", async () => {
  const scene = new Scene()
  scene.lock.set(true)
  const view = await scene.do(...answer().slice(0, 2), ({ inForm }) => inForm("Send answer")?.props.onClick?.())
  assert.equal(view.inForm("Send answer")?.props.disabled, true)
  assert.ok(text(view.form).includes("A bulk authorize is writing"))
  assert.deepEqual(scene.store.updates, [])
  scene.lock.set(false)

  let during = false
  scene.store.beforeRead = () => (during = scene.lock.held)
  await scene.do(press("Send answer"))
  assert.equal(during, true)
  assert.equal(scene.lock.held, false)
  assert.equal(scene.store.updates.length, 1)
})

test("the lock is given back after a refusal, a timeout and a changed ticket", async () => {
  for (const spoil of [
    (s: Store) => (s.refuse = "ownerNote"),
    (s: Store) => (s.reply = "throw"),
    (s: Store) => (s.beforeRead = () => (s.rows.T1.agentBlocked = flag(false))),
  ]) {
    const scene = new Scene()
    spoil(scene.store)
    await scene.do(...answer())
    assert.equal(scene.lock.held, false)
  }
})

test("two presses send one update, and Cancel and Esc do nothing while it is sent", async () => {
  const scene = new Scene()
  await scene.do(...answer(), ({ inForm, form }) => {
    assert.equal(inForm("Send answer")?.props.disabled, true)
    assert.equal(inForm("Cancel")?.props.disabled, true)
    inForm("Send answer")?.props.onClick?.()
    form.props.onKeyDown?.(event("Escape", true))
  }, (now) => assert.ok(now.form))
  assert.equal(scene.store.updates.length, 1)
})

test("nothing is sent from a load that failed, or behind another tab", async () => {
  for (const options of [{ readOnly: true }, { tab: false }]) {
    const scene = new Scene()
    await scene.do(...answer().slice(0, 2))
    Object.assign(scene.options, options)
    await scene.do(({ inForm }) => inForm("Send answer")?.props.onClick?.())
    assert.deepEqual(scene.store.updates, [])
    assert.equal(scene.render([]).box?.props.value, NOTE)
  }
})

test("opening one form keeps the text typed in another", async () => {
  const scene = new Scene()
  const view = await scene.do(...answer().slice(0, 2), press("Send to rework", "T2"))
  assert.equal(view.forms.length, 2)
  assert.equal(view.box?.props.value, NOTE)
})

test("a ticket is only Answered while it waits: not when it runs, or was blocked by the dispatcher", async () => {
  const { isAnswered } = await import("../blocks/control-room/src/model.ts")
  assert.equal(isAnswered(ticket({ ownerNote: "x" })), true)
  assert.equal(isAnswered(ticket({ ownerNote: "" })), false)
  assert.equal(isAnswered(ticket({ ownerNote: "x", agentStatus: "claude: building" })), false)
  assert.equal(isAnswered(ticket({ ownerNote: "x", agentStatus: "claude: PR ready, blocked: y" })), false)
})
