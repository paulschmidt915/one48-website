// localStorage with a sessionStorage fallback and a silent no-op when both are blocked (then there is no resume).

import type { Lang } from '@/lib/survey/definition'
import type { Answers } from './flow'

export const STORAGE_KEY = 'bl_survey_v1'

export type Saved = {
  token: string
  lang: Lang
  arm: string
  src: string
  answers: Answers
  orders: Record<string, string[]>
  ms: Record<string, number>
  stack: string[]
  screenIndex: number
  startedAt: number
  done: boolean
  extra: boolean
  ended: 'under18' | null
  replies: Record<string, { text: string; sig: string }>
}

function stores(): Storage[] {
  const out: Storage[] = []
  try { out.push(window.localStorage) } catch { /* blocked */ }
  try { out.push(window.sessionStorage) } catch { /* blocked */ }
  return out
}

export function loadSaved(): Saved | null {
  for (const s of stores()) {
    try {
      const raw = s.getItem(STORAGE_KEY)
      if (!raw) continue
      const v = JSON.parse(raw) as Partial<Saved>
      if (v && typeof v.token === 'string' && Array.isArray(v.stack) && v.stack.length > 0 && v.answers && typeof v.answers === 'object') {
        return {
          token: v.token,
          lang: v.lang === 'de' ? 'de' : 'en',
          arm: String(v.arm ?? ''),
          src: String(v.src ?? ''),
          answers: v.answers as Answers,
          orders: (v.orders ?? {}) as Record<string, string[]>,
          ms: (v.ms ?? {}) as Record<string, number>,
          stack: v.stack.filter((x) => typeof x === 'string'),
          screenIndex: Number(v.screenIndex ?? 0),
          startedAt: Number(v.startedAt ?? Date.now()),
          done: !!v.done,
          extra: !!v.extra,
          ended: v.ended === 'under18' ? 'under18' : null,
          replies: (v.replies && typeof v.replies === 'object' ? v.replies : {}) as Saved['replies'],
        }
      }
    } catch { /* try the next store */ }
  }
  return null
}

export function saveSaved(v: Saved): void {
  const raw = JSON.stringify(v)
  for (const s of stores()) {
    try {
      s.setItem(STORAGE_KEY, raw)
      return
    } catch { /* try the next store */ }
  }
}

export function clearSaved(): void {
  for (const s of stores()) {
    try { s.removeItem(STORAGE_KEY) } catch { /* ignore */ }
  }
}
