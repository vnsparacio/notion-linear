import { Worker } from "@notionhq/workers"

const worker = new Worker()
export default worker

// The owner's control room. It reads and writes rows in the Tickets database and
// reads the names in the Projects database. Every key below is bound to a real
// column in Notion, so no Notion ID appears in this repository.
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
        recommendedRoute: { name: "Recommended route", type: "select" },
        blockedBy: { name: "Blocked by", type: "relation" },
        agentStatus: { name: "Agent status", type: "rich_text" },
        agentBlocked: { name: "Agent blocked", type: "checkbox" },
        attempts: { name: "Attempts", type: "number" },
        priority: { name: "Priority", type: "select" },
        risk: { name: "Risk", type: "select" },
        source: { name: "Source", type: "select" },
        pr: { name: "PR", type: "url" },
        workstream: { name: "Workstream", type: "select" },
        project: { name: "Project", type: "relation" },
        ownerNote: { name: "Owner note", type: "rich_text" },
      },
    },
    // Only for the names behind `project`, which holds page ids.
    projects: {
      name: "Projects",
      description: "The Projects database from docs/schema.md. Read only.",
      icon: { type: "emoji", emoji: "📁" },
      properties: { name: { name: "Name", type: "title" } },
    },
  },
  pages: {},
  grants: [
    { action: "page.read", resource: "data_source:tickets" },
    { action: "page.update", resource: "data_source:tickets" },
    { action: "page.read", resource: "data_source:projects" },
    // Only for the "Open PR" link, which Notion confirms with the viewer.
    { action: "network.fetch", resource: "https://github.com" },
  ],
})

// The ticket header (specs/ENG-17): where a ticket stands, as a module in the
// layout of a ticket page. It is read only.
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
        pr: { name: "PR", type: "url" },
        prStatus: { name: "PR status", type: "rich_text" },
        checks: { name: "Checks", type: "rich_text" },
        spec: { name: "Spec", type: "url" },
        specRevision: { name: "Spec revision", type: "rich_text" },
        risk: { name: "Risk", type: "select" },
        runner: { name: "Runner", type: "select" },
        route: { name: "Route", type: "select" },
        writer: { name: "Writer", type: "rich_text" },
        agentStatus: { name: "Agent status", type: "rich_text" },
        attempts: { name: "Attempts", type: "number" },
        branch: { name: "Branch", type: "rich_text" },
        updated: { name: "Updated", type: "last_edited_time" },
        // Optional: the header works without it (specs/ENG-59).
        activity: { name: "Activity", type: "rich_text" },
      },
    },
  },
  pages: {},
  grants: [
    // Covers the ticket the header is on, which is a row of Tickets. Ask for
    // nothing on the containing page: Notion then asked on every ticket (F25).
    { action: "page.read", resource: "data_source:tickets" },
    // For the pull request link.
    { action: "network.fetch", resource: "https://github.com" },
  ],
})
