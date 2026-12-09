// Pure request validation for the survey API: no Firestore, no Next. Imports use relative paths
// (no "@/") so node:test can load this file directly (see validate.test.ts).

import { randomBytes, randomInt } from 'node:crypto'
import { AI_AFTER, EXTRA_SCREENS, PRICE_ARMS, SCREENS, SCREEN_IDS, SOURCE_RE, TOKEN_RE, answerSpecs } from '../definition'
import type { AnswerSpec, Lang, PriceArm } from '../definition'

export type Dev = 'ios' | 'android' | 'desktop' | 'other'
export type AnswerValue = string | number | string[]
export type AiScreen = (typeof AI_AFTER)[number]

export const MAX_KEYS_PER_CALL = 25
export const MAX_TEXT = 600
export const MAX_MS = 3_600_000
export const MAX_ORDER_LENGTH = 20

const DEVS: readonly string[] = ['ios', 'android', 'desktop', 'other']
const has = (o: object, k: string) => Object.prototype.hasOwnProperty.call(o, k)
const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

const SPECS = answerSpecs()
const SCREEN_SET = new Set<string>(SCREEN_IDS)

/** Every option id and grid row key of the definition: what an `order` list may contain. */
const KNOWN_ORDER_IDS = (() => {
  const ids = new Set<string>()
  for (const s of [...SCREENS, ...EXTRA_SCREENS]) {
    if ('options' in s) s.options.forEach((x) => ids.add(x.id))
    if ('rows' in s) s.rows.forEach((r) => ids.add(r.key))
    if ('parts' in s) s.parts.forEach((p) => p.options.forEach((x) => ids.add(x.id)))
  }
  for (const a of Object.values(SPECS)) if (a.type === 'option' || a.type === 'options') a.allowed.forEach((x) => ids.add(x))
  return ids
})()

// ---- Small checks ---------------------------------------------------------------------------------

export const isToken = (v: unknown): v is string => typeof v === 'string' && TOKEN_RE.test(v)
export const isScreenId = (v: unknown): v is string => typeof v === 'string' && SCREEN_SET.has(v)
export const isAiScreen = (v: unknown): v is AiScreen => typeof v === 'string' && (AI_AFTER as readonly string[]).includes(v)
export const parseLang = (v: unknown): Lang | null => (v === 'en' || v === 'de' ? v : null)
export const cleanSource = (v: unknown): string => (typeof v === 'string' && SOURCE_RE.test(v) ? v : '')
export const cleanDev = (v: unknown): Dev => (typeof v === 'string' && DEVS.includes(v) ? (v as Dev) : 'other')

/** Basic e-mail check: one @, no spaces or control characters, a dot in the domain, at most 254 characters. */
export function cleanEmail(v: unknown): string | null {
  if (typeof v !== 'string') return null
  const email = v.trim().toLowerCase()
  if (email.length < 5 || email.length > 254) return null
  if (/[\s\u0000-\u001f\u007f]/.test(email)) return null
  if (email.split('@').length !== 2) return null
  const [local, domain] = email.split('@')
  if (!local || local.length > 64) return null
  if (!/^[^.][^@]*\.[^.@]+$/.test(domain) || domain.includes('..')) return null
  return email
}

/** Text answer: line breaks and tabs become spaces, other control characters go, trimmed, at most `max` characters. */
export function cleanText(v: string, max = MAX_TEXT): string {
  const flat = v.replace(/[\r\n\t\p{Zl}\p{Zp}]+/gu, ' ').replace(/[\p{Cc}\p{Cf}]/gu, '')
  return [...flat.trim()].slice(0, max).join('').trim()
}

/** One answer against its rule. `undefined` = refused. */
export function checkAnswer(spec: AnswerSpec, v: unknown): AnswerValue | undefined {
  switch (spec.type) {
    case 'option':
      return typeof v === 'string' && spec.allowed.includes(v) ? v : undefined
    case 'options': {
      if (!Array.isArray(v) || v.length > spec.max) return undefined
      const seen = new Set<string>()
      for (const x of v) {
        if (typeof x !== 'string' || !spec.allowed.includes(x) || seen.has(x)) return undefined
        seen.add(x)
      }
      return [...seen]
    }
    case 'int':
      return typeof v === 'number' && Number.isInteger(v) && v >= spec.min && v <= spec.max ? v : undefined
    case 'text':
      return typeof v === 'string' ? cleanText(v, spec.max) : undefined
  }
}

// ---- Start ----------------------------------------------------------------------------------------

export const makeToken = () => randomBytes(16).toString('hex')

export function drawArm(draw: (max: number) => number = randomInt): PriceArm {
  return PRICE_ARMS[draw(PRICE_ARMS.length)]
}

export type StartInput = { lang: Lang; src: string; dev: Dev; honeypot: boolean }

export function parseStart(body: unknown): StartInput | null {
  if (!isRecord(body)) return null
  const lang = parseLang(body.lang)
  if (!lang) return null
  return { lang, src: cleanSource(body.src), dev: cleanDev(body.dev), honeypot: typeof body.website === 'string' && body.website !== '' }
}

// ---- Answer ---------------------------------------------------------------------------------------

export type AnswerInput = {
  token: string
  screen: string
  answers: Record<string, AnswerValue>
  ms: Record<string, number>
  order: Record<string, string[]>
  done: boolean
  extra: boolean | undefined
  /** Keys that were refused (unknown, invalid value, or over the per-call limit). */
  dropped: number
}

export function parseAnswer(body: unknown): AnswerInput | null {
  if (!isRecord(body) || !isToken(body.token) || !isScreenId(body.screen)) return null

  const out: AnswerInput = {
    token: body.token,
    screen: body.screen,
    answers: {},
    ms: {},
    order: {},
    done: body.done === true,
    extra: typeof body.extra === 'boolean' ? body.extra : undefined,
    dropped: 0,
  }
  let budget = MAX_KEYS_PER_CALL

  // Takes a key if the budget lasts; counts it as dropped otherwise.
  const take = () => {
    if (budget <= 0) return false
    budget--
    return true
  }

  if (isRecord(body.answers)) {
    for (const key of Object.keys(body.answers)) {
      const value = has(SPECS, key) ? checkAnswer(SPECS[key], body.answers[key]) : undefined
      if (value === undefined || !take()) out.dropped++
      else out.answers[key] = value
    }
  }

  if (isRecord(body.ms)) {
    for (const key of Object.keys(body.ms)) {
      const v = body.ms[key]
      const ok = SCREEN_SET.has(key) && typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= MAX_MS
      if (!ok || !take()) out.dropped++
      else out.ms[key] = v as number
    }
  }

  if (isRecord(body.order)) {
    for (const key of Object.keys(body.order)) {
      const v = body.order[key]
      const ok =
        SCREEN_SET.has(key) &&
        Array.isArray(v) &&
        v.length <= MAX_ORDER_LENGTH &&
        v.every((x) => typeof x === 'string' && KNOWN_ORDER_IDS.has(x)) &&
        new Set(v).size === v.length
      if (!ok || !take()) out.dropped++
      else out.order[key] = v as string[]
    }
  }

  return out
}

// ---- Beta -----------------------------------------------------------------------------------------

export type BetaInput = { email: string; lang: Lang; src: string; honeypot: boolean }

export function parseBeta(body: unknown): BetaInput | null {
  if (!isRecord(body)) return null
  const honeypot = typeof body.website === 'string' && body.website !== ''
  const email = cleanEmail(body.email)
  const lang = parseLang(body.lang)
  if (honeypot) return { email: email ?? '', lang: lang ?? 'en', src: '', honeypot }
  if (!email || !lang) return null
  return { email, lang, src: cleanSource(body.src), honeypot }
}

export function parseDelete(body: unknown): string | null {
  return isRecord(body) && isToken(body.token) ? body.token : null
}

// ---- Chat -----------------------------------------------------------------------------------------

export type ChatInput = { token: string; lang: Lang; screen: AiScreen; next: string | null; answers: Record<string, unknown> }

export function parseChat(body: unknown): ChatInput | null {
  if (!isRecord(body) || !isToken(body.token)) return null
  const lang = parseLang(body.lang)
  if (!lang || !isAiScreen(body.screen)) return null
  if (body.next !== undefined && body.next !== null && typeof body.next !== 'string') return null
  // An unknown next id just means "no topic".
  const next = typeof body.next === 'string' && SCREEN_SET.has(body.next) ? body.next : null
  return { token: body.token, lang, screen: body.screen, next, answers: isRecord(body.answers) ? body.answers : {} }
}
