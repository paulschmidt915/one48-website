// Shared glue of the five survey routes: JSON answers, body reading, a small best-effort rate limit and the store.

import { createHash, randomUUID } from 'node:crypto'
import { getStore } from './store'
import type { SurveyStore } from './store'

export const json = (body: object, status = 200, cache = 'no-store') =>
  Response.json(body, { status, headers: { 'Cache-Control': cache } })

export const bad = () => json({ error: 'Bad request.' }, 400)
export const failed = () => json({ error: 'Something went wrong. Please try again later.' }, 502)

const MAX_BODY = 20_000

/** The JSON body, or null when it is missing, too large or not JSON. */
export async function readJson(request: Request): Promise<unknown | null> {
  try {
    const length = Number(request.headers.get('content-length') ?? 0)
    if (length > MAX_BODY) return null
    const text = await request.text()
    if (text.length > MAX_BODY) return null
    return JSON.parse(text)
  } catch {
    return null
  }
}

// ---- Rate limit: per instance, in memory, keyed by a salted hash (the raw IP is never kept or logged) ----

const LIMIT = 120
const WINDOW_MS = 60_000
const hits = new Map<string, { count: number; reset: number }>()
let salt = randomUUID()
let saltDay = new Date().toISOString().slice(0, 10)

function limited(request: Request, route: string): boolean {
  const now = Date.now()
  const day = new Date(now).toISOString().slice(0, 10)
  if (day !== saltDay) {
    saltDay = day
    salt = randomUUID()
    hits.clear()
  }
  const ip = (request.headers.get('x-forwarded-for')?.split(',')[0] ?? request.headers.get('x-real-ip') ?? 'unknown').trim()
  const key = createHash('sha256').update(`${salt}|${route}|${ip}`).digest('hex')

  if (hits.size > 5000) for (const [k, v] of hits) if (v.reset <= now) hits.delete(k)
  const entry = hits.get(key)
  if (!entry || entry.reset <= now) {
    hits.set(key, { count: 1, reset: now + WINDOW_MS })
    return false
  }
  entry.count++
  return entry.count > LIMIT
}

/** Rate limit only (for routes that need no store): the 429 response, or null. */
export const rateLimit = (request: Request, route: string): Response | null =>
  limited(request, route) ? json({ error: 'Too many requests. Please try again in a minute.' }, 429) : null

/** Rate limit and store for a route: the store, or the response to send instead. */
export function gate(request: Request, route: string): { store: SurveyStore } | { response: Response } {
  if (limited(request, route)) return { response: json({ error: 'Too many requests. Please try again in a minute.' }, 429) }
  const store = getStore()
  if (!store) return { response: json({ error: 'The survey is not available right now.' }, 503) }
  return { store }
}

/** Logs only the error code, never request data. */
export function logFailure(route: string, e: unknown) {
  console.error(`survey/${route}: failed`, (e as { code?: string })?.code ?? 'unknown')
}
