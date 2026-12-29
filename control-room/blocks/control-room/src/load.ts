// The loading rules, outside React so they can be tested.
import type {
  DataSourceQuerySnapshot,
  DataSourceState,
  DataSourceQuery,
} from "@notionhq/custom-blocks/data-sources"

export type Binding = DataSourceState
export type Result = DataSourceQuerySnapshot

/** The latest answer from each subscription of one attempt at loading. */
export type Feeds = { attempt: number; binding: Binding; result: Result }

export function freshFeeds(attempt: number): Feeds {
  return {
    attempt,
    binding: { status: "success", type: "loading" },
    result: { status: "loading", items: [], hasMore: false },
  }
}

/** An earlier attempt's answers count for nothing once a new one has begun. */
export function feedsFor(feeds: Feeds, attempt: number) {
  return feeds.attempt === attempt ? feeds : freshFeeds(attempt)
}

/**
 * Subscribes to the database and the query. Releasing and connecting again
 * sends both requests again, which is the only way the SDK has to ask twice.
 */
export function connect(
  source: { subscribe(listener: (binding: Binding) => void): () => void },
  query: DataSourceQuery,
  limit: number,
  listen: (patch: { binding: Binding } | { result: Result }) => void
) {
  const releaseSource = source.subscribe((binding) => listen({ binding }))
  const releaseQuery = query.subscribe({
    limit,
    onSnapshot: (result) => listen({ result }),
  })
  return () => {
    releaseSource()
    releaseQuery()
  }
}

/** Whether an optional column is mapped under Data access. */
export function isMapped(binding: Binding, key: string) {
  return (
    binding.status === "success" &&
    binding.type === "available" &&
    Boolean(binding.getPropertyByKey(key))
  )
}

export type Load<T> =
  | { phase: "loading" }
  | { phase: "error"; message: string }
  | { phase: "unavailable" }
  | { phase: "not_bound" }
  | { phase: "unmapped"; columns: string[] }
  | { phase: "ready"; rows: T }

/** `required` maps the keys of the columns that must be bound to their labels. */
export function readLoad<T>(
  binding: Binding,
  result: Result,
  required: Record<string, string>,
  rows: T
): Load<T> {
  if (binding.status === "error")
    return { phase: "error", message: binding.error.message }
  if (binding.type === "loading") return { phase: "loading" }
  if (binding.type !== "available") return { phase: binding.type }
  const columns = Object.entries(required)
    .filter(([key]) => !binding.getPropertyByKey(key))
    .map(([, label]) => label)
  if (columns.length) return { phase: "unmapped", columns }
  if (result.status === "error")
    return { phase: "error", message: result.error.message }
  if (result.status === "loading") return { phase: "loading" }
  return { phase: "ready", rows }
}

/**
 * The rows to show, given those shown so far. A load that is under way or has
 * failed keeps them. A database that cannot be shown drops them.
 */
export function rowsToShow<T>(kept: T | null, load: Load<T>): T | null {
  if (load.phase === "ready") return load.rows
  return load.phase === "loading" || load.phase === "error" ? kept : null
}
