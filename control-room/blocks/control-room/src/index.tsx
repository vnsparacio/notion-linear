import "@notionhq/custom-blocks/nds.css"
import "@notionhq/custom-blocks/scrollbars.css"
import { NotionCustomBlock } from "@notionhq/custom-blocks/react"
import { createRoot } from "react-dom/client"
import { App } from "./App"
import "./style.css"
import "./waves.css"
import "./bulk.css"

const root = document.getElementById("root")
if (!root) throw new Error("Missing #root element")

createRoot(root).render(
  <NotionCustomBlock fallback={<p className="note">Loading tickets…</p>}>
    <App />
  </NotionCustomBlock>
)
