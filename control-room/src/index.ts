import { Worker } from "@notionhq/workers"

const worker = new Worker()
export default worker

// The owner's control room. It reads and writes rows in the Tickets
// database only; every key below is bound to a real column in Notion, so no
// Notion ID appears in this repository.
worker.customBlock("controlRoom", {
  path: "./blocks/control-room",
  command: "npx vite build",
  output: "dist",
  name: "Control room",
  description:
    "The owner's queue: answer blocked agents, merge, authorize and triage tickets.",
  icon: { type: "emoji", emoji: "🛠️" },
  slashCommand: "control-room",
  version: 1,
  dataSources: {
    tickets: {
      name: "Tickets",
      description: "The Tickets database from docs/schema.md.",
      icon: { type: "emoji", emoji: "🎫" },
      properties: {
        title: { name: "Title", type: "title" },
        ticketId: { name: "Ticket ID", type: "unique_id" },
        status: { name: "Status", type: "status" },
        authorized: { name: "Authorized", type: "checkbox" },
        runner: { name: "Runner", type: "select" },
        route: { name: "Route", type: "select" },
        blockedBy: { name: "Blocked by", type: "relation" },
        agentStatus: { name: "Agent status", type: "rich_text" },
        agentBlocked: { name: "Agent blocked", type: "checkbox" },
        attempts: { name: "Attempts", type: "number" },
        priority: { name: "Priority", type: "select" },
        risk: { name: "Risk", type: "select" },
        source: { name: "Source", type: "select" },
        pr: { name: "PR", type: "url" },
        workstream: { name: "Workstream", type: "select" },
      },
    },
  },
  pages: {},
  grants: [
    { action: "page.read", resource: "data_source:tickets" },
    { action: "page.update", resource: "data_source:tickets" },
    // Only for the "Open PR" link, which Notion confirms with the viewer.
    { action: "network.fetch", resource: "https://github.com" },
  ],
})

// A trial of the ticket header (ENG-17, step 3): the lifecycle strip only, as
// a module in the layout of a ticket page. It asks for the access the finished
// header will use, so that the approval the owner is asked for is the real one.
worker.customBlock("ticketHeader", {
  path: "./blocks/ticket-header",
  command: "npx vite build",
  output: "dist",
  name: "Ticket header",
  description: "Where a ticket stands, at the top of its page.",
  icon: { type: "emoji", emoji: "🎫" },
  version: 1,
  dataSources: {
    tickets: {
      name: "Tickets",
      description: "The Tickets database from docs/schema.md.",
      icon: { type: "emoji", emoji: "🎫" },
      properties: {
        status: { name: "Status", type: "status" },
      },
    },
  },
  pages: {},
  grants: [
    // To tell which column is Status, and later the names of open blockers.
    // None on the containing page: that probably made Notion ask on every
    // ticket. Whether this one covers reading the ticket is on trial.
    { action: "page.read", resource: "data_source:tickets" },
    // For the pull request link.
    { action: "network.fetch", resource: "https://github.com" },
  ],
})
