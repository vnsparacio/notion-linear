// Just enough of a document for react-dom to mount a view in plain node, so a
// test can click, wait and hand it new rows. There is no layout and no event
// system: `props` calls the handler React attached to the element.

class Node {
  ownerDocument: unknown = page
  parentNode: Node | null = null
  childNodes: Node[] = []
  style = {}
  value = ""
  checked = false
  selected = false
  multiple = false
  attributes: Record<string, string> = {}
  constructor(
    readonly nodeType: number,
    readonly nodeName: string,
    public nodeValue = ""
  ) {}
  namespaceURI = "http://www.w3.org/1999/xhtml"
  get tagName() {
    return this.nodeName
  }
  get firstChild() {
    return this.childNodes[0] ?? null
  }
  get lastChild() {
    return this.childNodes.at(-1) ?? null
  }
  get nextSibling(): Node | null {
    const all = this.parentNode?.childNodes ?? []
    return all[all.indexOf(this) + 1] ?? null
  }
  get options() {
    return find(this, (n) => n.nodeName === "OPTION")
  }
  get textContent(): string {
    return this.nodeType === 3 ? this.nodeValue : this.childNodes.map((n) => n.textContent).join("")
  }
  set textContent(value: string) {
    this.childNodes = value ? [new Node(3, "#text", value)] : []
  }
  insertBefore(child: Node, before: Node | null) {
    child.parentNode?.removeChild(child)
    child.parentNode = this
    this.childNodes.splice(before ? this.childNodes.indexOf(before) : this.childNodes.length, 0, child)
    return child
  }
  appendChild(child: Node) {
    return this.insertBefore(child, null)
  }
  removeChild(child: Node) {
    this.childNodes.splice(this.childNodes.indexOf(child), 1)
    child.parentNode = null
    return child
  }
  setAttribute(name: string, value: string) {
    this.attributes[name] = String(value)
  }
  removeAttribute(name: string) {
    delete this.attributes[name]
  }
  hasAttribute(name: string) {
    return name in this.attributes
  }
  addEventListener() {}
  removeEventListener() {}
  focus() {}
  scrollIntoView() {}
}
export type { Node }

const page: Record<string, unknown> = {
  nodeType: 9,
  nodeName: "#document",
  createElement: (name: string) => new Node(1, name.toUpperCase()),
  createTextNode: (text: string) => new Node(3, "#text", text),
  addEventListener() {},
  removeEventListener() {},
  activeElement: null,
}
page.documentElement = page.body = new Node(1, "BODY")
page.ownerDocument = null

const view = { document: page, HTMLIFrameElement: class {}, addEventListener() {}, removeEventListener() {} }
page.defaultView = view
Object.assign(globalThis, { window: view, document: page, IS_REACT_ACT_ENVIRONMENT: true })

export function find(node: Node, match: (n: Node) => boolean): Node[] {
  return node.childNodes.flatMap((n) => [...(match(n) ? [n] : []), ...find(n, match)])
}

type Props = {
  type?: string
  value?: string
  checked?: boolean
  disabled?: boolean
  onClick?(): void
  onChange?(event: unknown): void
}
/** The props React last gave an element. */
export function props(node: Node) {
  const key = Object.keys(node).find((k) => k.startsWith("__reactProps$"))
  return (node as unknown as Record<string, Props>)[key!]
}

/** What `window.localStorage` is, for as long as a test needs it. */
export function setStorage(storage: unknown) {
  Object.defineProperty(view, "localStorage", { configurable: true, get: () => (typeof storage === "function" ? storage() : storage) })
}

/** An empty element to mount in. */
export const container = () => new Node(1, "DIV")
