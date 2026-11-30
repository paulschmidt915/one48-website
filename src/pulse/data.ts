// Everything the page needs, gathered on the server and cached with the page (see app/pulse/page.tsx).

import { fetchFeed } from './feeds'
import { labs } from './sources'
import { fetchBoards, type Boards } from './stats'
import { summarize } from './summarize'

export type Post = {
  id: string
  lab: string
  title: string
  url: string
  date: string | null
  summary?: string
  /** Other labs that told the same story. */
  also?: string[]
}

export type Pulse = { at: string; posts: Post[]; boards: Boards }

/** Posts older than this are not shown. */
const maxAge = 45 * 86400_000

export async function getPulse(): Promise<Pulse> {
  const [results, boards] = await Promise.all([Promise.all(labs.map(fetchFeed)), fetchBoards()])
  const now = Date.now()
  const items = results.flatMap((r) => r.items).filter((i) => i.date && now - Date.parse(i.date) < maxAge)
  const notes = await summarize(items)

  // Fold repeats into the post they repeat; drop what the model called noise.
  const byId = new Map(items.map((i) => [i.id, i]))
  const also = new Map<string, Set<string>>()
  const folded = new Set<string>()
  for (const i of items) {
    const n = notes[i.id]
    const target = n?.dup ? byId.get(n.dup) : undefined
    if (!target || target.source === i.source || notes[target.id]?.keep === false) continue
    folded.add(i.id)
    also.set(target.id, (also.get(target.id) ?? new Set()).add(i.source))
  }

  const posts: Post[] = items
    .filter((i) => notes[i.id]?.keep !== false && !folded.has(i.id))
    .sort((a, b) => b.date!.localeCompare(a.date!))
    .map((i) => ({
      id: i.id,
      lab: i.source,
      title: i.title,
      url: i.url,
      date: i.date,
      ...(notes[i.id]?.summary ? { summary: notes[i.id].summary } : {}),
      ...(also.has(i.id) ? { also: [...also.get(i.id)!] } : {}),
    }))

  return { at: new Date().toISOString(), posts, boards }
}
