// The AI layer: an OpenAI model reads every new post once, writes what it says in a few sentences,
// drops noise (bug-fix notes, off-topic and promotional posts) and spots the same story told by two
// labs. Results are kept per post in Vercel's Runtime Cache, so each post is read only once.

import crypto from 'node:crypto'
import { getCache } from '@vercel/functions'
import OpenAI from 'openai'
import { fetchArticle, type Item } from './feeds'
import { labName } from './sources'

export type Note = {
  keep: boolean
  /** Two or three sentences on what the post says. */
  summary?: string
  /** Id of the post that already tells this story. */
  dup?: string
}

const model = process.env.PULSE_MODEL || 'gpt-6-luna'
const version = 'v2'
const ttl = 60 * 60 * 24 * 45
const perCall = 6

const key = (id: string) => `${version}:${crypto.createHash('sha256').update(id).digest('base64url').slice(0, 22)}`

const instructions = `You write the news list of AI Pulse, a page for people who follow AI professionally.

For every NEW post:
1. summary: two or three plain sentences (at most 50 words) on what the post actually says: what was released, found or decided, with the concrete facts (names, numbers, availability). No hype, no "In this post", no opinions. Write in English.
2. keep: false for noise: maintenance notes that only fix bugs, posts not about AI (gaming deals, consumer hardware promotions, holiday posts), and marketing without news (customer stories, webinars, events, hiring). Otherwise true. When unsure, keep.
3. duplicate_of: if the post reports the same announcement as another post (NEW or KNOWN), the key of the original (the lab that made it, or the earlier post); otherwise null.`

const schema = {
  type: 'object',
  additionalProperties: false,
  required: ['posts'],
  properties: {
    posts: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['key', 'keep', 'summary', 'duplicate_of'],
        properties: {
          key: { type: 'string' },
          keep: { type: 'boolean' },
          summary: { type: 'string' },
          duplicate_of: { type: ['string', 'null'] },
        },
      },
    },
  },
}

type Raw = { key: string; keep: boolean; summary: string; duplicate_of: string | null }

async function ask(client: OpenAI, fresh: (Item & { body: string })[], known: Item[]): Promise<Map<string, Note>> {
  const byKey = new Map<string, Item>()
  const blocks = fresh.map((i, n) => {
    byKey.set(`n${n + 1}`, i)
    return `<post key="n${n + 1}" lab="${labName[i.source] ?? i.source}" date="${i.date?.slice(0, 10) ?? '?'}">\n# ${i.title}\n${i.body || '(no text available: judge by the title)'}\n</post>`
  })
  const context = known.map((i, n) => {
    byKey.set(`k${n + 1}`, i)
    return `k${n + 1} | ${labName[i.source] ?? i.source} | ${i.date?.slice(0, 10) ?? '?'} | ${i.title}`
  })

  const res = await client.responses.create({
    model,
    instructions,
    input: [
      'NEW posts:',
      ...blocks,
      '',
      'KNOWN posts, already on the page (only for spotting duplicates):',
      ...(context.length ? context : ['(none)']),
    ].join('\n'),
    reasoning: { effort: 'low' },
    max_output_tokens: 4000,
    text: { format: { type: 'json_schema', name: 'pulse_posts', schema, strict: true } },
  })
  if (res.status === 'incomplete') throw new Error(`incomplete: ${res.incomplete_details?.reason ?? 'unknown'}`)
  const raw = (JSON.parse(res.output_text) as { posts: Raw[] }).posts

  const out = new Map<string, Note>()
  for (const p of raw) {
    const item = byKey.get(p.key)
    if (!item || !p.key.startsWith('n')) continue
    const dup = p.duplicate_of ? byKey.get(p.duplicate_of) : undefined
    out.set(item.id, {
      keep: p.keep,
      ...(p.keep && p.summary.trim() ? { summary: p.summary.trim() } : {}),
      ...(dup && dup.id !== item.id ? { dup: dup.id } : {}),
    })
  }
  return out
}

/** Notes for all posts, by post id. Posts without one (no API key, or the call failed) are shown with their title only. */
export async function summarize(items: Item[]): Promise<Record<string, Note>> {
  if (!items.length) return {}
  const cache = getCache({ namespace: 'pulse' })
  const found = await Promise.all(items.map((i) => cache.get(key(i.id)).catch(() => undefined) as Promise<Note | undefined>))
  const notes: Record<string, Note> = {}
  const fresh: Item[] = []
  items.forEach((i, n) => (found[n] ? (notes[i.id] = found[n]) : fresh.push(i)))
  if (!fresh.length || !process.env.OPENAI_API_KEY) return notes

  // Newest first, so a story and its repeats usually land in the same call.
  fresh.sort((a, b) => (b.date ?? '').localeCompare(a.date ?? ''))
  const known = () =>
    items
      .filter((i) => notes[i.id]?.keep && !notes[i.id].dup)
      .sort((a, b) => (b.date ?? '').localeCompare(a.date ?? ''))
      .slice(0, 50)

  const client = new OpenAI({ timeout: 60_000, maxRetries: 1 })
  // At most 90 new posts per rebuild (the first one has a backlog); three calls at a time.
  const batches: Item[][] = []
  for (let start = 0; start < Math.min(fresh.length, 90); start += perCall) batches.push(fresh.slice(start, start + perCall))
  for (let round = 0; round < batches.length; round += 3) {
    const results = await Promise.all(
      batches.slice(round, round + 3).map(async (batch) => {
        // The feed's own text is enough when it is long; otherwise read the post.
        const withBody = await Promise.all(batch.map(async (i) => ({ ...i, body: i.text.length > 1200 ? i.text : (await fetchArticle(i.url)) || i.text })))
        try {
          return await ask(client, withBody, known())
        } catch (err) {
          if (err instanceof OpenAI.RateLimitError) console.warn('[pulse] summaries rate limited')
          else if (err instanceof OpenAI.APIError) console.warn(`[pulse] summaries API error ${err.status}:`, err.message)
          else console.warn('[pulse] summaries failed:', err instanceof Error ? err.message : err)
          return null
        }
      }),
    )
    await Promise.all(
      results.flatMap((got) =>
        got
          ? [...got].map(([id, note]) => {
              notes[id] = note
              return cache.set(key(id), note, { ttl, name: 'pulse-note' }).catch(() => undefined)
            })
          : [],
      ),
    )
    if (results.every((r) => r === null)) break
  }
  return notes
}
