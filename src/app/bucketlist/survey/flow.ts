import {
  EXTRA_CONDITIONS,
  EXTRA_SCREENS,
  SAVE_OPTIONS,
  SCREENS,
  SOURCE_RE,
  type Lang,
  type Screen,
} from '@/lib/survey/definition'

export type AnswerValue = string | number | string[]
export type Answers = Record<string, AnswerValue>

/** Pseudo screen shown after the optional block (or when the offer is declined). Never sent to the server. */
export const DONE_ID = 'done'

const ALL: Screen[] = [...SCREENS, ...EXTRA_SCREENS]
export const screenById = (id: string): Screen | undefined => ALL.find((s) => s.id === id)
export const isExtraScreen = (id: string) => EXTRA_SCREENS.some((s) => s.id === id)

/** The optional block for these answers (e_nopay only after "Not at all open"). */
export function extraList(answers: Answers): Screen[] {
  return EXTRA_SCREENS.filter((s) => {
    const c = EXTRA_CONDITIONS[s.id]
    return !c || answers[c.key] === c.equals
  })
}

/** Screen after `id`; the thanks screen has no automatic successor (the offer leads into the extras). */
export function nextId(id: string, answers: Answers): string {
  if (isExtraScreen(id)) {
    const list = extraList(answers)
    const i = list.findIndex((s) => s.id === id)
    return list[i + 1]?.id ?? DONE_ID
  }
  let i = SCREENS.findIndex((s) => s.id === id) + 1
  while (i < SCREENS.length && isSkipped(SCREENS[i].id, answers)) i++
  return SCREENS[i]?.id ?? DONE_ID
}

/** The phone check is about saved places, so it is left out for people who save none. */
function isSkipped(id: string, answers: Answers): boolean {
  return id === 'phone' && Array.isArray(answers.save) && answers.save.includes('none')
}

// ---- Time budget (seconds), scaled so the main flow adds up to about 160 s ---------------------------

const rawBudget = (s: Screen): number => {
  switch (s.kind) {
    case 'welcome': return 8
    case 'single': return s.id === 'top1' ? 12 : 6
    case 'multi': return 10
    case 'scale': return 6
    case 'grid': return 8 + s.rows.length * 5
    case 'pair': return 14
    case 'freqTop': return 7
    case 'solve': return 12
    case 'concept': return 18
    case 'price': return 9
    case 'beta': return 8
    case 'text': return 18
    case 'thanks': return 0
  }
}
const MAIN_TOTAL = SCREENS.reduce((n, s) => n + rawBudget(s), 0)
const SCALE = 160 / MAIN_TOTAL
export const budget = (s: Screen) => rawBudget(s) * SCALE

export type Progress = { fraction: number; secondsLeft: number }

/** Progress at screen `id`: share of the budget behind us and seconds still ahead (this screen included). */
export function progressAt(id: string, answers: Answers): Progress {
  const list = isExtraScreen(id) ? extraList(answers) : SCREENS
  const i = list.findIndex((s) => s.id === id)
  if (i < 0) return { fraction: 1, secondsLeft: 0 }
  const total = list.reduce((n, s) => n + budget(s), 0) || 1
  const before = list.slice(0, i).reduce((n, s) => n + budget(s), 0)
  return { fraction: Math.min(1, before / total), secondsLeft: total - before }
}

// ---- Shuffling -----------------------------------------------------------------------------------------

function shuffle<T>(items: T[]): T[] {
  const a = items.slice()
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

/** New random order of ids for a shuffled screen: "other" then exclusive options (none/nothing) stay last. */
export function makeOrder(s: Screen): string[] | null {
  if (s.kind === 'grid') return s.shuffle ? shuffle(s.rows.map((r) => r.key)) : null
  if ((s.kind === 'single' || s.kind === 'multi') && s.shuffle) {
    const head = s.options.filter((x) => !x.exclusive && x.id !== 'other').map((x) => x.id)
    const other = s.options.filter((x) => !x.exclusive && x.id === 'other').map((x) => x.id)
    const tail = s.options.filter((x) => x.exclusive).map((x) => x.id)
    return [...shuffle(head), ...other, ...tail]
  }
  return null
}

/** Items in the stored order; anything the order does not know keeps its place at the end. */
export function inOrder<T>(items: T[], idOf: (t: T) => string, order?: string[]): T[] {
  if (!order) return items
  const rank = (t: T) => {
    const i = order.indexOf(idOf(t))
    return i < 0 ? order.length : i
  }
  return items.slice().sort((a, b) => rank(a) - rank(b))
}

// ---- Solve screen --------------------------------------------------------------------------------------

/** Tools ticked in `save` that the respondent can pick from; `auto` is the answer when no choice is needed. */
export function solveTools(answers: Answers): { tools: string[]; auto: string | null } {
  const saved = Array.isArray(answers.save) ? answers.save : []
  const tools = SAVE_OPTIONS.filter((x) => saved.includes(x.id) && x.id !== 'none').map((x) => x.id)
  if (tools.length >= 2) return { tools, auto: null }
  return { tools, auto: tools.length === 1 ? tools[0] : 'none' }
}

// ---- Small helpers ---------------------------------------------------------------------------------------

export const TOKEN_KEY = 'bl_survey_v1'

export function parseSource(search: string): string {
  const raw = new URLSearchParams(search).get('s')?.toLowerCase() ?? ''
  return SOURCE_RE.test(raw) ? raw : ''
}

export function detectLang(search: string): Lang {
  const q = new URLSearchParams(search).get('lang')?.toLowerCase()
  if (q === 'de' || q === 'en') return q
  const nav = typeof navigator !== 'undefined' ? (navigator.languages?.[0] ?? navigator.language ?? '') : ''
  return nav.toLowerCase().startsWith('de') ? 'de' : 'en'
}

export function detectDevice(): 'ios' | 'android' | 'desktop' | 'other' {
  if (typeof navigator === 'undefined') return 'other'
  const ua = navigator.userAgent
  if (/iPhone|iPad|iPod/i.test(ua) || (/Macintosh/i.test(ua) && navigator.maxTouchPoints > 1)) return 'ios'
  if (/Android/i.test(ua)) return 'android'
  if (/Windows|Macintosh|X11|CrOS|Linux/i.test(ua)) return 'desktop'
  return 'other'
}

// ---- Chat helpers ----------------------------------------------------------------------------------------

/** Answer keys a screen writes. */
export function screenKeys(s: Screen): string[] {
  switch (s.kind) {
    case 'single': case 'multi': case 'scale': case 'freqTop': case 'price': case 'text': case 'beta': return [s.key]
    case 'grid': return s.rows.map((r) => r.key)
    case 'pair': return s.parts.map((p) => p.key)
    case 'solve': return [s.keys.tool, s.keys.rating]
    default: return []
  }
}

/** Fingerprint of a screen's answers: a stored reply is reused only while it still matches. */
export function screenSig(id: string, answers: Answers): string {
  const s = screenById(id)
  return JSON.stringify((s ? screenKeys(s) : []).map((k) => answers[k] ?? null))
}

export const reducedMotion = () => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
