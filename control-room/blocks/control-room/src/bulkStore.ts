// Bulk authorize over the Notion pages on screen (specs/ENG-18, F10).
import type { NotionPage } from "@notionhq/custom-blocks/pages"
import { selectable, type Store } from "./bulk"
import type { Ticket } from "./model"
import { gateProperties } from "./notion"

/** What is on screen at this moment. */
export type Screen = {
  /** The selected tickets that the Tickets tab lists. */
  listed: Ticket[]
  /** The rows are from an earlier load, or are gone, so nothing may be written. */
  readOnly: boolean
  pages: Map<string, Pick<NotionPage, "updateByKey">>
}

export function bulkStore(screen: () => Screen): Store {
  return {
    async check(id) {
      // Lets the screen draw rows that arrived during the last write.
      await new Promise((resolve) => setTimeout(resolve, 0))
      const { listed, readOnly } = screen()
      if (readOnly) return "stale"
      return listed.some((t) => t.id === id && selectable(t)) ? "eligible" : "ineligible"
    },
    async write(id, write) {
      const page = screen().pages.get(id)
      if (!page) return "The ticket's page is not loaded."
      const result = await page.updateByKey({ properties: gateProperties(write) })
      return result.status === "error" ? result.error.message : ""
    },
  }
}
