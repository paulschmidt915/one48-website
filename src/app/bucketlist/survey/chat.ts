// Turns the flow state into the chat thread: which bot and person bubbles exist right now.
// Pure: everything is derived from the history stack, the stored answers, orders and replies, so Back and
// resume rebuild the same thread without any extra bookkeeping.

import {
  AI_AFTER,
  COPY,
  CHAT_COPY,
  FREQUENCY,
  SAVE_OPTIONS,
  TENSIONS,
  TOP_IDS,
  priceText,
  type Lang,
  type Opt,
  type Screen,
} from '@/lib/survey/definition'
import { DONE_ID, inOrder, screenById, solveTools, type Answers } from './flow'

export type Item =
  | { key: string; type: 'bot'; text: string; hint?: string; tone?: 'tint' }
  | { key: string; type: 'user'; text: string; muted?: boolean }
  | { key: string; type: 'cards'; screen: Extract<Screen, { kind: 'concept' }> }
  | { key: string; type: 'thanks' }
  | { key: string; type: 'typing' }

export type BuildCtx = { lang: Lang; answers: Answers; orders: Record<string, string[]>; arm: string }

type Bot = { text: string; hint?: string; tone?: 'tint' } | { cards: Extract<Screen, { kind: 'concept' }> }
/** One question/answer pair. `user()` is the person's bubble text, undefined when unanswered, null when no answer is expected. */
type Step = { bot: Bot[]; user: () => string | null | undefined }

const L = (x: { en: string; de: string }, lang: Lang) => x[lang]

const label = (opts: Opt[], id: unknown, lang: Lang) => {
  const o = opts.find((x) => x.id === id)
  return o ? L(o.label, lang) : undefined
}
const rated = (labels: { en: string; de: string }[], v: unknown, lang: Lang) =>
  typeof v === 'number' && v >= 1 && v <= 5 ? `${v} · ${L(labels[v - 1], lang)}` : undefined

export function stepsOf(screen: Screen, c: BuildCtx): Step[] {
  const { lang, answers, orders } = c
  const a = answers
  switch (screen.kind) {
    case 'welcome':
      return [{ bot: [{ text: L(CHAT_COPY.intro, lang) }], user: () => L(COPY.welcome.start, lang) }]
    case 'single':
      return [{ bot: [{ text: L(screen.q, lang) }], user: () => label(screen.options, a[screen.key], lang) }]
    case 'multi':
      return [
        {
          bot: [{ text: L(screen.q, lang), hint: screen.hint ? L(screen.hint, lang) : undefined }],
          user: () => {
            const v = Array.isArray(a[screen.key]) ? (a[screen.key] as string[]) : []
            const out = screen.options.filter((o) => v.includes(o.id)).map((o) => L(o.label, lang))
            return out.length ? out.join(', ') : undefined
          },
        },
      ]
    case 'price':
      return [
        {
          bot: [
            { text: L(screen.intro, lang), tone: 'tint' },
            { text: L(screen.q, lang).replace('{price}', priceText(c.arm || '299', lang)) },
          ],
          user: () => label(screen.options, a[screen.key], lang),
        },
      ]
    case 'scale':
      return [{ bot: [{ text: L(screen.q, lang) }], user: () => rated(screen.scale.labels, a[screen.key], lang) }]
    case 'freqTop': {
      const i = TOP_IDS.indexOf(a.top1 as (typeof TOP_IDS)[number])
      const bot: Bot[] = []
      if (i >= 0) bot.push({ text: `“${L(TENSIONS[i].text, lang)}”`, tone: 'tint' })
      bot.push({ text: L(screen.q, lang) })
      return [{ bot, user: () => rated(FREQUENCY.labels, a[screen.key], lang) }]
    }
    case 'grid': {
      const rows = inOrder(screen.rows, (r) => r.key, orders[screen.id])
      return rows.map((r, i) => ({
        bot: i === 0 ? [{ text: L(screen.q, lang) }, { text: L(r.text, lang) }] : [{ text: L(r.text, lang) }],
        user: () => rated(screen.scale.labels, a[r.key], lang),
      }))
    }
    case 'pair':
      return screen.parts.map((p, i) => ({
        bot: i === 0 ? [{ text: L(screen.q, lang), hint: L(screen.hint, lang) }, { text: L(p.q, lang) }] : [{ text: L(p.q, lang) }],
        user: () => label(p.options, a[p.key], lang),
      }))
    case 'solve': {
      const { auto } = solveTools(a)
      const rating: Step = {
        bot: [{ text: L(screen.qRating, lang) }],
        user: () => rated(screen.scale.labels, a[screen.keys.rating], lang),
      }
      if (auto !== null) return [rating]
      return [{ bot: [{ text: L(screen.qTool, lang) }], user: () => label(SAVE_OPTIONS, a[screen.keys.tool], lang) }, rating]
    }
    case 'concept':
      return [{ bot: [{ text: L(screen.intro, lang) }, { cards: screen }], user: () => null }]
    case 'text':
      return [{ bot: [{ text: L(screen.q, lang) }], user: () => (typeof a[screen.key] === 'string' && (a[screen.key] as string).trim() ? (a[screen.key] as string) : undefined) }]
    case 'beta':
      return [
        { bot: [{ text: L(screen.q, lang) }], user: () => (a[screen.key] === 'yes' ? L(screen.yes, lang) : a[screen.key] === 'no' ? L(screen.no, lang) : undefined) },
        { bot: [{ text: L(screen.emailLabel, lang) }], user: () => null },
      ]
    case 'thanks':
      return []
  }
}

/** How many steps the screen has right now (the beta e-mail step exists only after "yes"). */
export function stepCount(screen: Screen, c: BuildCtx): number {
  if (screen.kind === 'beta') return c.answers[screen.key] === 'yes' ? 2 : 1
  return Math.max(1, stepsOf(screen, c).length)
}

/** Where the dock starts on a screen: the first unanswered step, or the last one when all are answered (Back). */
export function defaultSub(screen: Screen, c: BuildCtx): number {
  const steps = stepsOf(screen, c)
  const n = stepCount(screen, c)
  for (let i = 0; i < n; i++) if (steps[i]?.user() === undefined) return i
  return n - 1
}

export type Turn = { from: string; phase: 'typing' | 'reply' } | null

export type ThreadInput = BuildCtx & {
  stack: string[]
  replies: Record<string, { text: string; sig: string }>
  turn: Turn
  sub: number
  /** Typing between the steps of one screen (grid rows, pair parts). */
  stepTyping: boolean
  phase: 'run' | 'under18'
  startBusy: boolean
  extra: boolean
}

export function buildThread(p: ThreadInput): Item[] {
  const items: Item[] = []
  const last = p.stack.length - 1
  const hideCurrent = p.turn !== null

  const pushStep = (id: string, k: number, step: Step, withUser: boolean, userRequired: boolean) => {
    step.bot.forEach((b, j) => {
      const key = `${id}:${k}:b${j}`
      if ('cards' in b) items.push({ key, type: 'cards', screen: b.cards })
      else items.push({ key, type: 'bot', text: b.text, hint: b.hint, tone: b.tone })
    })
    if (!withUser) return
    const u = step.user()
    if (u === null) return
    if (u === undefined) {
      if (userRequired) items.push({ key: `${id}:${k}:u`, type: 'user', text: L(COPY.skip, p.lang), muted: true })
      return
    }
    items.push({ key: `${id}:${k}:u`, type: 'user', text: u })
  }

  for (let i = 0; i <= last; i++) {
    const id = p.stack[i]
    const isCur = i === last
    if (id === 'thanks') {
      if (isCur && hideCurrent) continue
      items.push({ key: 'thanks', type: 'thanks' })
      const nxt = p.stack[i + 1]
      if (nxt) {
        items.push({ key: 'thanks:u', type: 'user', text: L(nxt === DONE_ID ? COPY.thanks.moreNo : COPY.thanks.moreYes, p.lang) })
      } else {
        items.push({ key: 'thanks:offer', type: 'bot', text: L(COPY.thanks.more, p.lang), hint: L(COPY.thanks.moreLead, p.lang) })
      }
      continue
    }
    if (id === DONE_ID) {
      if (isCur && hideCurrent) continue
      items.push({ key: 'done', type: 'bot', text: L(COPY.thanks.done, p.lang) })
      continue
    }
    const screen = screenById(id)
    if (!screen) continue
    const steps = stepsOf(screen, p)
    const welcomePending = id === 'welcome' && isCur && p.startBusy
    const completed = !isCur || p.phase === 'under18' || welcomePending
    if (completed) {
      const n = screen.kind === 'beta' ? stepCount(screen, p) : steps.length
      for (let k = 0; k < n; k++) {
        // a skipped screen shows its first question once and the "skipped" bubble, not every part
        if (k > 0 && steps[k - 1].user() === undefined) break
        pushStep(id, k, steps[k], true, true)
      }
      const reply = p.replies[id]
      const typingHere = p.turn?.from === id && p.turn.phase === 'typing'
      if (reply && (AI_AFTER as readonly string[]).includes(id) && !typingHere) {
        items.push({ key: `${id}:r`, type: 'bot', text: reply.text })
      }
    } else if (!hideCurrent) {
      const sub = Math.min(p.sub, steps.length - 1)
      for (let k = 0; k <= sub; k++) {
        if (k === sub && p.stepTyping) break
        pushStep(id, k, steps[k], k < sub, false)
      }
    }
  }
  if (p.phase === 'under18' && !p.turn) items.push({ key: 'under18', type: 'bot', text: L(COPY.under18, p.lang) })
  if (p.turn?.phase === 'typing' || p.stepTyping || (p.startBusy && p.stack.length === 1)) items.push({ key: 'typing', type: 'typing' })
  return items
}
