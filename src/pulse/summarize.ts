// The AI layer: an OpenAI model reads every new post once, writes what it says in a few sentences,
// keeps what matters for the models (drops bug-fix notes, minor product features, promotion), flags
// the big stories and spots the same story told twice. Results are kept per post in Vercel's
// Runtime Cache, so each post is read only once.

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
  /** A big story for the model landscape, with a short headline for the list of changes. */
  headline?: string
}

const model = process.env.PULSE_MODEL || 'gpt-6-luna'
const version = 'v3'
const ttl = 60 * 60 * 24 * 45
const perCall = 6

const key = (id: string) => `${version}:${crypto.createHash('sha256').update(id).digest('base64url').slice(0, 22)}`

const instructions = `You write the news list of AI Pulse, a page for people who decide which AI model to use, which provider to pay for, and want to know which models lead. The page is about the frontier models and the labs behind them.

Sources are the AI labs' blogs and the essays of their CEOs (for example Dario Amodei of Anthropic, Sam Altman of OpenAI).

For every NEW post:
1. summary: two or three plain sentences (at most 50 words) on what the post actually says: what was released, found or decided, with the concrete facts (names, numbers, availability, dates). For an essay, the decisions it announces first (what the lab will release, hold back or delay, and until when), then its main claim. No hype, no "In this post", no opinions. Write in English.
2. keep: true when the post matters for the models: new or updated models, what they can do, benchmarks, prices, plans and availability, models withheld, limited or shut down, safety decisions about models, the lab's strategy (CEO essays included), research on frontier models, and big company news of the labs (IPO, leadership, mergers). false for: notes that only fix bugs, minor product features that do not change which model to pick (settings, UI, integrations), posts not about AI, personal posts, and marketing without news (customer stories, webinars, events, hiring). When unsure, keep. A lab or its CEO saying how it trains, releases, pauses or limits its own models is always keep=true.
3. major: true only for the few stories that change which models people can use or what the leading labs will ship: a new frontier model, a lab pausing, holding back or delaying models (also when this is announced inside a long essay), a big price or plan change, a model being shut down. Company finance (IPO, funding, shares), partnerships, research results and opinion pieces without a decision are never major. Most posts are false.
4. headline: when major, at most 9 words saying what happened, starting with the actor (for example "Anthropic pauses release of new frontier models"). Otherwise an empty string.
5. duplicate_of: if the post reports the same announcement as another post (NEW or KNOWN), the key of the original (the lab that made it, or the earlier post); otherwise null. Two labs writing about a similar topic are not duplicates; only the same announcement is.`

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
        required: ['key', 'keep', 'summary', 'major', 'headline', 'duplicate_of'],
        properties: {
          key: { type: 'string' },
          keep: { type: 'boolean' },
          summary: { type: 'string' },
          major: { type: 'boolean' },
          headline: { type: 'string' },
          duplicate_of: { type: ['string', 'null'] },
        },
      },
    },
  },
}

type Raw = { key: string; keep: boolean; summary: string; major: boolean; headline: string; duplicate_of: string | null }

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
    reasoning: { effort: 'medium' },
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
      ...(p.keep && p.major && p.headline.trim() ? { headline: p.headline.trim() } : {}),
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
  // At most 90 new posts per rebuild (the first one has a backlog); five calls at a time.
  const batches: Item[][] = []
  for (let start = 0; start < Math.min(fresh.length, 90); start += perCall) batches.push(fresh.slice(start, start + perCall))
  for (let round = 0; round < batches.length; round += 5) {
    const results = await Promise.all(
      batches.slice(round, round + 5).map(async (batch) => {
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

// ───────── Quote of the week: one sentence from a CEO's essay ─────────

export type Quote = { text: string; who: string; role: string; lab: string | null; url: string; date: string }

const quoteInstructions = `You pick the quote of the week for AI Pulse, a page for people who decide which AI model to use and which provider to pay for.

From the essay below, pick the three sentences that a reader of that page would most want to know, best first: decisions about the author's models (what gets released, held back, delayed or limited, and why), or else the author's clearest claims about where the models are going. Copy each exactly as written, word for word, one whole sentence without changing, shortening or joining anything. Each must be at most 35 words: leave out longer sentences. Return an empty list if the essay has no such sentence.`

const quoteKey = (id: string) => `q4:${crypto.createHash('sha256').update(id).digest('base64url').slice(0, 22)}`
const squash = (s: string) =>
  s
    .toLowerCase()
    .replace(/[‘’`]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[–—]/g, '-')
    .replace(/\s+/g, ' ')
    .trim()

/** The quote from the newest of these essays that has one. Quotes are kept per post, like the notes. */
export async function quoteOfTheWeek(essays: { id: string; url: string; date: string; who: string; role: string; lab: string | null }[]): Promise<Quote | null> {
  const cache = getCache({ namespace: 'pulse' })
  const client = process.env.OPENAI_API_KEY ? new OpenAI({ timeout: 60_000, maxRetries: 1 }) : null
  for (const e of essays.slice(0, 3)) {
    // A miss is undefined or null, depending on the cache.
    let text = (await cache.get(quoteKey(e.id)).catch(() => null)) as string | null | undefined
    if (typeof text !== 'string') {
      if (!client) continue
      const body = await fetchArticle(e.url, 12000)
      if (body.length < 300) continue
      try {
        const res = await client.responses.create({
          model,
          instructions: quoteInstructions,
          input: body,
          reasoning: { effort: 'low' },
          max_output_tokens: 1500,
          text: {
            format: {
              type: 'json_schema',
              name: 'pulse_quotes',
              strict: true,
              schema: { type: 'object', additionalProperties: false, required: ['quotes'], properties: { quotes: { type: 'array', items: { type: 'string' } } } },
            },
          },
        })
        const picks = (JSON.parse(res.output_text) as { quotes: string[] }).quotes.map((q) => q.trim().replace(/^["“]|["”]$/g, '')).filter(Boolean)
        // Only words the author really wrote: the first sentence that is found in the essay as it is, and short.
        const flat = squash(body)
        text = picks.find((q) => flat.includes(squash(q)) && q.split(/\s+/).length <= 40) ?? ''
        if (!text && picks.length) console.warn(`[pulse] no quote used (not verbatim or too long): ${picks[0].slice(0, 80)}`)
        // Kept only when the essay has an answer (a found quote, or none at all); a miss is tried again next time.
        if (text || !picks.length) await cache.set(quoteKey(e.id), text, { ttl, name: 'pulse-quote' }).catch(() => undefined)
      } catch (err) {
        console.warn('[pulse] quote failed:', err instanceof Error ? err.message : err)
        continue
      }
    }
    if (text) return { text, who: e.who, role: e.role, lab: e.lab, url: e.url, date: e.date }
  }
  return null
}
