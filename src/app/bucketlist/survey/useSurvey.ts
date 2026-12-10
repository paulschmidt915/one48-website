'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { AI_AFTER, CHAT_FALLBACK, PRICE_ARMS, SCREENS, EXTRA_SCREENS, TOKEN_RE, type Lang } from '@/lib/survey/definition'
import { AnswerQueue, fetchChat, startSurvey, type Payload } from './api'
import {
  DONE_ID,
  detectDevice,
  detectLang,
  extraList,
  makeOrder,
  nextId,
  parseSource,
  reducedMotion,
  screenById,
  screenSig,
  solveTools,
  type Answers,
} from './flow'
import { clearSaved, loadSaved, saveSaved, type Saved } from './storage'

export type Phase = 'boot' | 'resume' | 'run' | 'under18'

export type State = {
  phase: Phase
  lang: Lang
  src: string
  token: string | null
  arm: string
  answers: Answers
  orders: Record<string, string[]>
  ms: Record<string, number>
  stack: string[]
  navKey: number
  dir: 'fwd' | 'back'
  done: boolean
  extra: boolean
  startBusy: boolean
  startError: boolean
  startedAt: number
  /** Bot replies by the screen they follow (stored locally so a resumed chat looks the same). */
  replies: Record<string, { text: string; sig: string }>
  /** The bot is "typing" after an answer: `typing` until the reply arrives, then `reply`. */
  turn: { from: string; phase: 'typing' | 'reply' } | null
}

const MAX_VISIT_MS = 10 * 60 * 1000
const ALL_IDS = [...SCREENS, ...EXTRA_SCREENS].map((s) => s.id)

const initial: State = {
  phase: 'boot',
  lang: 'en',
  src: '',
  token: null,
  arm: '',
  answers: {},
  orders: {},
  ms: {},
  stack: ['welcome'],
  navKey: 0,
  dir: 'fwd',
  done: false,
  extra: false,
  startBusy: false,
  startError: false,
  startedAt: 0,
  replies: {},
  turn: null,
}

export const currentOf = (s: State) => s.stack[s.stack.length - 1]

const svIndex = () => {
  try {
    const v = (window.history.state as { sv?: unknown } | null)?.sv
    return typeof v === 'number' ? v : null
  } catch {
    return null
  }
}
const pushHistory = (sv: number) => {
  try { window.history.pushState({ ...(window.history.state ?? {}), sv }, '') } catch { /* ignore */ }
}
const replaceHistory = (sv: number) => {
  try { window.history.replaceState({ ...(window.history.state ?? {}), sv }, '') } catch { /* ignore */ }
}

export function useSurvey() {
  const [state, setState] = useState<State>(initial)
  const ref = useRef<State>(initial)
  const queue = useRef<AnswerQueue | null>(null)
  const enteredAt = useRef<number | null>(null)
  const savedRef = useRef<Saved | null>(null)
  const resumedAt = useRef(0)
  const turnSeq = useRef(0)
  if (!queue.current) queue.current = new AnswerQueue()

  const actions = useMemo(() => {
    const q = queue.current as AnswerQueue

    const persist = (s: State) => {
      if (!s.token) return
      const cur = currentOf(s)
      saveSaved({
        token: s.token,
        lang: s.lang,
        arm: s.arm,
        src: s.src,
        answers: s.answers,
        orders: s.orders,
        ms: s.ms,
        stack: s.stack,
        screenIndex: Math.max(0, ALL_IDS.indexOf(cur)),
        startedAt: s.startedAt,
        done: s.done,
        extra: s.extra,
        ended: s.phase === 'under18' ? 'under18' : null,
        replies: s.replies,
      })
    }
    const commit = (n: State) => {
      ref.current = n
      setState(n)
      persist(n)
    }

    /** Close the running visit of the current screen; returns the new ms map and what to send. */
    const closeVisit = (s: State): { ms: Record<string, number>; send?: Record<string, number> } => {
      const cur = currentOf(s)
      if (enteredAt.current == null || !screenById(cur)) return { ms: s.ms }
      const el = Math.max(0, Math.min(MAX_VISIT_MS, Date.now() - enteredAt.current))
      const total = (s.ms[cur] ?? 0) + el
      enteredAt.current = null
      return { ms: { ...s.ms, [cur]: total }, send: { [cur]: total } }
    }

    const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms))

    /** The chat choreography after an answer: typing, maybe a model reply, then the next question shows. */
    const startTurn = async (from: string, dest: string | null) => {
      const my = ++turnSeq.current
      const s0 = ref.current
      const fast = reducedMotion() || Date.now() - resumedAt.current < 3000
      const ai = (AI_AFTER as readonly string[]).includes(from) && !!s0.token
      commit({ ...s0, turn: { from, phase: 'typing' } })
      const t0 = Date.now()
      let text: string | null = null
      const sig = screenSig(from, s0.answers)
      if (ai) {
        const prev = s0.replies[from]
        text =
          prev && prev.sig === sig
            ? prev.text
            : await fetchChat({ token: s0.token as string, lang: s0.lang, screen: from, next: dest && screenById(dest) ? dest : null, answers: s0.answers })
      }
      const minTyping = ai ? (fast ? 350 : 600) : fast ? 200 : 350
      const left = minTyping - (Date.now() - t0)
      if (left > 0) await sleep(left)
      if (turnSeq.current !== my) return
      if (ai) {
        const s = ref.current
        const lines = CHAT_FALLBACK[from as (typeof AI_AFTER)[number]]
        const line = text ?? lines[Math.floor(Math.random() * lines.length)][s.lang]
        commit({ ...s, replies: { ...s.replies, [from]: { text: line, sig } }, turn: { from, phase: 'reply' } })
        await sleep(fast ? 150 : 250)
        if (turnSeq.current !== my) return
      }
      commit({ ...ref.current, turn: null })
    }

    const go = (dest: string, patch: Answers = {}, flags: { extra?: boolean } = {}) => {
      const s = ref.current
      const payload: Payload = {}
      const { ms, send } = closeVisit(s)
      if (send) payload.ms = send
      const answers: Answers = { ...s.answers, ...patch }
      const out: Answers = { ...patch }
      if (dest === 'solve') {
        const { tools, auto } = solveTools(answers)
        if (auto !== null) {
          answers.main_tool = auto
          out.main_tool = auto
        } else if (typeof answers.main_tool === 'string' && !tools.includes(answers.main_tool)) {
          delete answers.main_tool
        }
      }
      const orders = { ...s.orders }
      const target = screenById(dest)
      if (target && !orders[dest]) {
        const o = makeOrder(target)
        if (o) {
          orders[dest] = o
          payload.order = { [dest]: o }
        }
      }
      let done = s.done
      if (dest === 'thanks' && !done) {
        done = true
        payload.done = true
      }
      let extra = s.extra
      if (flags.extra && !extra) {
        extra = true
        payload.extra = true
      }
      // the API needs a screen with every call; after the last question there is no next one, so it names the one just answered
      payload.screen = target ? dest : currentOf(s)
      if (Object.keys(out).length) payload.answers = out
      enteredAt.current = Date.now()
      const stack = [...s.stack, dest]
      const from = currentOf(s)
      commit({ ...s, answers, orders, ms, stack, done, extra, dir: 'fwd', navKey: s.navKey + 1 })
      pushHistory(stack.length - 1)
      q.add(payload, 350)
      void startTurn(from, target ? dest : null)
    }

    const endUnder18 = (patch: Answers) => {
      const s = ref.current
      const { ms, send } = closeVisit(s)
      const payload: Payload = { screen: currentOf(s), answers: patch }
      if (send) payload.ms = send
      commit({ ...s, answers: { ...s.answers, ...patch }, ms, phase: 'under18', navKey: s.navKey + 1 })
      q.add(payload, 0)
      void q.flush()
      void startTurn(currentOf(s), null)
    }

    const stepTo = (length: number) => {
      const s = ref.current
      if (length < 1 || length >= s.stack.length) return
      const { ms, send } = closeVisit(s)
      enteredAt.current = Date.now()
      turnSeq.current += 1
      commit({ ...s, ms, stack: s.stack.slice(0, length), dir: 'back', navKey: s.navKey + 1, turn: null })
      if (send) q.add({ ms: send }, 400)
    }

    const pauseVisit = () => {
      const s = ref.current
      if (s.phase !== 'run' && s.phase !== 'under18') return
      const { ms, send } = closeVisit(s)
      if (!send) return
      commit({ ...s, ms })
      q.add({ ms: send }, 0)
    }

    const apply = (sv: Saved, lang: Lang, phase: Phase) => {
      q.setToken(sv.token)
      enteredAt.current = Date.now()
      commit({
        ...ref.current,
        phase,
        lang,
        src: sv.src,
        token: sv.token,
        arm: sv.arm,
        answers: sv.answers,
        orders: sv.orders,
        ms: sv.ms,
        stack: sv.stack,
        done: sv.done,
        extra: sv.extra,
        startedAt: sv.startedAt,
        replies: sv.replies ?? {},
        turn: null,
        navKey: ref.current.navKey + 1,
      })
    }

    return {
      boot() {
        const search = window.location.search
        const src = parseSource(search)
        const hasLang = /[?&]lang=(de|en)\b/i.test(search)
        const saved = loadSaved()
        savedRef.current = saved
        let lang = detectLang(search)
        if (saved && !hasLang) lang = saved.lang
        replaceHistory(0)
        if (saved && saved.ended) {
          ref.current = { ...ref.current, src: saved.src }
          apply(saved, lang, 'under18')
        } else if (saved && saved.stack.length > 1) {
          commit({ ...ref.current, phase: 'resume', lang, src })
        } else {
          commit({ ...ref.current, phase: 'run', lang, src })
          enteredAt.current = Date.now()
        }
      },

      resume(yes: boolean) {
        const saved = savedRef.current
        const s = ref.current
        if (yes && saved) {
          apply(saved, s.lang, 'run')
          saved.stack.forEach((_, i) => {
            if (i > 0) pushHistory(i)
          })
          const top = saved.stack[saved.stack.length - 1]
          // re-send everything we have locally: the server merges, so this is harmless and heals lost calls
          q.add(
            {
              answers: saved.answers,
              ms: saved.ms,
              order: saved.orders,
              screen: screenById(top) ? top : undefined,
              done: saved.done || undefined,
              extra: saved.extra || undefined,
            },
            0,
          )
        } else {
          clearSaved()
          savedRef.current = null
          enteredAt.current = Date.now()
          commit({ ...initial, phase: 'run', lang: s.lang, src: parseSource(window.location.search), navKey: s.navKey + 1 })
        }
      },

      setLang(lang: Lang) {
        commit({ ...ref.current, lang })
      },

      async start(honeypot: string) {
        const s = ref.current
        if (s.startBusy) return
        commit({ ...s, startBusy: true, startError: false })
        try {
          const r = await startSurvey({
            lang: s.lang,
            src: s.src || undefined,
            dev: detectDevice(),
            website: honeypot || undefined,
          })
          if (!TOKEN_RE.test(r.token) || !(PRICE_ARMS as readonly string[]).includes(r.arm)) throw new Error('bad start')
          q.setToken(r.token)
          commit({ ...ref.current, token: r.token, arm: r.arm, startedAt: Date.now(), startBusy: false })
          go(nextId('welcome', {}))
        } catch {
          commit({ ...ref.current, startBusy: false, startError: true })
        }
      },

      /** Store answers without leaving the screen. `queue: false` keeps them local (typing). */
      answer(patch: Answers, opts: { queue?: boolean; now?: boolean } = {}) {
        const s = ref.current
        commit({ ...s, answers: { ...s.answers, ...patch } })
        if (opts.queue === false) return
        q.add({ answers: patch }, opts.now ? 0 : 700)
        if (opts.now) void q.flush()
      },

      /** Leave the current screen, storing `patch` on the way. */
      advance(patch: Answers = {}) {
        const s = ref.current
        const cur = currentOf(s)
        const sc = screenById(cur)
        if (sc?.kind === 'single') {
          const opt = sc.options.find((x) => x.id === patch[sc.key])
          if (opt?.endsSurvey) return endUnder18(patch)
        }
        go(nextId(cur, { ...s.answers, ...patch }), patch)
      },

      goExtra() {
        const s = ref.current
        go(extraList(s.answers)[0]?.id ?? DONE_ID, {}, { extra: true })
      },

      goDone() {
        go(DONE_ID)
      },

      back() {
        const s = ref.current
        if (s.stack.length < 2) return
        if (svIndex() === s.stack.length - 1) {
          try { window.history.back(); return } catch { /* fall through */ }
        }
        stepTo(s.stack.length - 1)
      },

      onPop(e: PopStateEvent) {
        const sv = (e.state as { sv?: unknown } | null)?.sv
        const s = ref.current
        if (typeof sv !== 'number' || s.phase !== 'run') return
        if (sv < s.stack.length - 1) stepTo(sv + 1)
      },

      pauseVisit,
      resumeVisit() {
        resumedAt.current = Date.now()
        if (enteredAt.current == null && (ref.current.phase === 'run' || ref.current.phase === 'under18')) enteredAt.current = Date.now()
      },
      flush: () => void q.flush(),
    }
  }, [])

  useEffect(() => {
    actions.boot()
    const onPop = (e: PopStateEvent) => actions.onPop(e)
    const onHide = () => {
      actions.pauseVisit()
      actions.flush()
    }
    const onVis = () => {
      if (document.visibilityState === 'hidden') onHide()
      else actions.resumeVisit()
    }
    window.addEventListener('popstate', onPop)
    window.addEventListener('pagehide', onHide)
    document.addEventListener('visibilitychange', onVis)
    return () => {
      window.removeEventListener('popstate', onPop)
      window.removeEventListener('pagehide', onHide)
      document.removeEventListener('visibilitychange', onVis)
    }
  }, [actions])

  useEffect(() => {
    document.documentElement.lang = state.lang
  }, [state.lang])

  return { state, ...actions }
}
