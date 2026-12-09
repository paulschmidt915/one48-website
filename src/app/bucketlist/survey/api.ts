// Client for /api/survey/*. Answers go through a queue that never blocks the UI: merged, sent with
// keepalive, retried with backoff, flushed when the page is hidden.

import { CHAT_LIMITS, type Lang } from '@/lib/survey/definition'
import type { Answers } from './flow'

export type Payload = {
  screen?: string
  answers?: Answers
  ms?: Record<string, number>
  order?: Record<string, string[]>
  done?: boolean
  extra?: boolean
}

export type Aggregate = {
  n: number
  completed: number
  tension?: Record<string, number>
  top1?: Record<string, number>
  friction?: Record<string, number>
}

const json = { 'Content-Type': 'application/json' }

async function post(path: string, body: unknown, keepalive = false): Promise<Response> {
  return fetch(path, { method: 'POST', headers: json, body: JSON.stringify(body), keepalive, cache: 'no-store' })
}

export async function startSurvey(body: { lang: Lang; src?: string; dev?: string; website?: string }): Promise<{ token: string; arm: string }> {
  const res = await post('/api/survey/start', body)
  if (!res.ok) throw new Error(`start ${res.status}`)
  const data = (await res.json()) as { token?: unknown; arm?: unknown }
  if (typeof data.token !== 'string' || typeof data.arm !== 'string') throw new Error('start: bad response')
  return { token: data.token, arm: data.arm }
}

export async function sendBeta(body: { email: string; lang: Lang; src?: string; website?: string }): Promise<void> {
  const res = await post('/api/survey/beta', body)
  if (!res.ok) throw new Error(`beta ${res.status}`)
}

export async function fetchStats(): Promise<Aggregate | null> {
  try {
    const res = await fetch('/api/survey/stats')
    if (!res.ok) return null
    const data = (await res.json()) as { aggregate?: Aggregate | null }
    return data.aggregate ?? null
  } catch {
    return null
  }
}

/** One short model reply for the chat; null on any failure or after the timeout (the caller uses a static line). */
export async function fetchChat(body: { token: string; lang: Lang; screen: string; next: string | null; answers: Answers }): Promise<string | null> {
  const ctl = new AbortController()
  const timer = setTimeout(() => ctl.abort(), CHAT_LIMITS.timeoutMs)
  try {
    const answers: Answers = {}
    for (const [k, v] of Object.entries(body.answers)) if (!k.startsWith('e_')) answers[k] = v
    const res = await fetch('/api/survey/chat', {
      method: 'POST',
      headers: json,
      body: JSON.stringify({ ...body, answers }),
      signal: ctl.signal,
      cache: 'no-store',
    })
    if (!res.ok) return null
    const data = (await res.json()) as { text?: unknown }
    if (typeof data.text !== 'string') return null
    const text = data.text.replace(/\s+/g, ' ').trim()
    return text && text.length <= CHAT_LIMITS.maxChars * 2 ? text : null
  } catch {
    return null
  } finally {
    clearTimeout(timer)
  }
}

function merge(a: Payload | null, b: Payload): Payload {
  if (!a) return { ...b }
  return {
    screen: b.screen ?? a.screen,
    answers: { ...a.answers, ...b.answers },
    ms: { ...a.ms, ...b.ms },
    order: { ...a.order, ...b.order },
    done: a.done || b.done || undefined,
    extra: a.extra || b.extra || undefined,
  }
}

/** The API takes at most 25 keys per call: split a big payload (a resume re-sync) into several. */
function takeChunk(p: Payload, limit = 24): [Payload, Payload | null] {
  let room = limit
  const chunk: Payload = { screen: p.screen, done: p.done, extra: p.extra }
  const rest: Payload = {}
  for (const field of ['answers', 'ms', 'order'] as const) {
    const entries = Object.entries(p[field] ?? {})
    if (!entries.length) continue
    const take = entries.slice(0, room)
    const left = entries.slice(room)
    room -= take.length
    if (take.length) (chunk as Record<string, unknown>)[field] = Object.fromEntries(take)
    if (left.length) (rest as Record<string, unknown>)[field] = Object.fromEntries(left)
  }
  return [chunk, Object.keys(rest).length ? rest : null]
}

export class AnswerQueue {
  private token: string | null = null
  private pending: Payload | null = null
  private timer: ReturnType<typeof setTimeout> | null = null
  private inflight = false
  private failures = 0
  private listening = false

  setToken(token: string | null) {
    this.token = token
    this.pending = null
    this.failures = 0
    if (this.timer) clearTimeout(this.timer)
    this.timer = null
    if (token && !this.listening && typeof window !== 'undefined') {
      this.listening = true
      window.addEventListener('online', () => this.flush())
    }
  }

  add(p: Payload, delay = 500) {
    if (!this.token) return
    this.pending = merge(this.pending, p)
    this.schedule(delay)
  }

  private schedule(delay: number) {
    if (this.timer) clearTimeout(this.timer)
    this.timer = setTimeout(() => void this.flush(), delay)
  }

  /** Send what is pending now (also called when the page is hidden). */
  async flush(): Promise<void> {
    if (this.timer) clearTimeout(this.timer)
    this.timer = null
    if (!this.token || this.inflight || !this.pending) return
    const token = this.token
    const [snapshot, rest] = takeChunk(this.pending)
    this.pending = rest
    this.inflight = true
    try {
      const res = await post('/api/survey/answer', { token, ...snapshot }, true)
      if (res.ok || (res.status >= 400 && res.status < 500 && res.status !== 408 && res.status !== 429)) {
        // sent, or refused for good (unknown token, invalid body): do not loop
        this.failures = 0
      } else {
        throw new Error(String(res.status))
      }
    } catch {
      if (this.token === token) {
        this.pending = merge(snapshot, this.pending ?? {})
        this.failures += 1
        this.schedule(Math.min(30000, 1000 * 2 ** (this.failures - 1)))
      }
    } finally {
      this.inflight = false
    }
    if (this.pending && this.failures === 0) this.schedule(0)
  }
}
