// Everything the page needs, gathered on the server and cached with the page (see app/pulse/page.tsx).

import { fetchFeed } from './feeds'
import { labs, people } from './sources'
import { fetchModels, type Models } from './models'
import { fetchLeaderboard, type Ranked } from './stats'
import { fetchStatus, type Status } from './status'
import { quoteOfTheWeek, summarize, type Quote } from './summarize'

export type Post = {
  id: string
  lab: string
  title: string
  url: string
  date: string | null
  summary?: string
  /** Other labs that told the same story. */
  also?: string[]
  /** Set for the big stories: a short headline for the list of changes. */
  headline?: string
}

export type Pulse = {
  at: string
  posts: Post[]
  models: Models | null
  leaderboard: Ranked[] | null
  quote: Quote | null
  /** As the page was built; the page asks for a fresh one when it opens. */
  status: Status
}

/** Posts older than this are not shown. */
const maxAge = 45 * 86400_000

export async function getPulse(): Promise<Pulse> {
  const [results, models, leaderboard, status] = await Promise.all([Promise.all(labs.map(fetchFeed)), fetchModels(), fetchLeaderboard(), fetchStatus(1800)])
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
      ...(notes[i.id]?.headline ? { headline: notes[i.id].headline } : {}),
      ...(also.has(i.id) ? { also: [...also.get(i.id)!] } : {}),
    }))

  // The newest essays by the CEOs, for the quote of the week.
  // (An essay folded into the lab's own post about the same story still counts.)
  const essays = items
    .filter((i) => people.some((s) => s.id === i.source) && notes[i.id]?.keep !== false)
    .sort((a, b) => b.date!.localeCompare(a.date!))
    .map((i) => {
      const s = people.find((x) => x.id === i.source)!
      return { id: i.id, url: i.url, date: i.date!, who: s.name, role: s.role!, lab: s.maker ?? null }
    })
  const quote = await quoteOfTheWeek(essays)

  return { at: new Date().toISOString(), posts, models, leaderboard, quote, status }
}
