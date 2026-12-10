'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { COPY, type Lang } from '@/lib/survey/definition'
import { buildThread, defaultSub, stepCount, type BuildCtx } from './chat'
import { UI } from './copy'
import Dock from './Dock'
import { ArrowLeft } from './icons'
import { DONE_ID, progressAt, reducedMotion, screenById } from './flow'
import { Resume } from './screens/Notices'
import Thread from './Thread'
import { t, type Ctx } from './ui'
import { currentOf, useSurvey } from './useSurvey'

function LangToggle({ lang, onChange }: { lang: Lang; onChange: (l: Lang) => void }) {
  return (
    <div className="sv-lang" role="group" aria-label={t(UI.language, lang)}>
      {(['en', 'de'] as const).map((l) => (
        <button key={l} type="button" lang={l} aria-pressed={lang === l} onClick={() => onChange(l)} className="sv-lang-btn">
          <span className={lang === l ? 'is-active' : ''}>{l.toUpperCase()}</span>
        </button>
      ))}
    </div>
  )
}

export default function Survey() {
  const sv = useSurvey()
  const { state } = sv
  const { lang } = state
  const cur = currentOf(state)
  const screen = screenById(cur)
  const running = state.phase === 'run'
  const chatting = running || state.phase === 'under18'

  // ---- step inside a screen (grid row, pair part, beta e-mail) ----
  const bctx: BuildCtx = useMemo(() => ({ lang, answers: state.answers, orders: state.orders, arm: state.arm }), [lang, state.answers, state.orders, state.arm])
  const subKey = `${state.navKey}:${cur}`
  const [subState, setSubState] = useState<{ key: string; idx: number } | null>(null)
  const [stepTyping, setStepTyping] = useState(false)
  const typingTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const defSub = screen ? defaultSub(screen, bctx) : 0
  const sub = subState?.key === subKey ? subState.idx : defSub

  useEffect(() => {
    setStepTyping(false)
    if (typingTimer.current) clearTimeout(typingTimer.current)
  }, [subKey])
  useEffect(() => () => { if (typingTimer.current) clearTimeout(typingTimer.current) }, [])

  const onStep = (idx: number) => {
    setSubState({ key: subKey, idx })
    setStepTyping(true)
    if (typingTimer.current) clearTimeout(typingTimer.current)
    typingTimer.current = setTimeout(() => setStepTyping(false), reducedMotion() ? 150 : 320)
  }
  const back = () => {
    if (stepTyping || sub > 0) {
      if (typingTimer.current) clearTimeout(typingTimer.current)
      setStepTyping(false)
      if (sub > 0 && screen) {
        setSubState({ key: subKey, idx: stepTyping ? Math.max(0, sub - 1) : sub - 1 })
        return
      }
      if (stepTyping) return
    }
    sv.back()
  }

  const ctx: Ctx = useMemo(
    () => ({
      lang,
      answers: state.answers,
      orders: state.orders,
      arm: state.arm,
      src: state.src,
      answer: sv.answer,
      advance: sv.advance,
      goExtra: sv.goExtra,
      goDone: sv.goDone,
      first: false,
    }),
    [lang, state.answers, state.orders, state.arm, state.src, sv.answer, sv.advance, sv.goExtra, sv.goDone],
  )

  const items = useMemo(
    () =>
      chatting
        ? buildThread({
            ...bctx,
            stack: state.stack,
            replies: state.replies,
            turn: state.turn,
            sub: Math.min(sub, screen ? stepCount(screen, bctx) - 1 : 0),
            stepTyping,
            phase: state.phase === 'under18' ? 'under18' : 'run',
            startBusy: state.startBusy,
            extra: state.extra,
          })
        : [],
    [chatting, bctx, state.stack, state.replies, state.turn, sub, screen, stepTyping, state.phase, state.startBusy, state.extra],
  )

  // ---- dock: visible only when it is the person's turn ----
  const busy = state.turn !== null || stepTyping || state.startBusy
  // nothing is left to tap on the very last message, so no empty dock bar
  const dockVisible = running && !busy && cur !== DONE_ID
  const appRef = useRef<HTMLDivElement>(null)
  const dockRef = useRef<HTMLDivElement>(null)
  const [dockH, setDockH] = useState(0)
  const dockKey = `${subKey}:${sub}`
  useEffect(() => {
    const el = dockRef.current
    const app = appRef.current
    if (!dockVisible || !el || !app) {
      setDockH(0)
      return
    }
    const measure = () => setDockH(Math.ceil(app.clientHeight - el.offsetTop))
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    ro.observe(app)
    return () => ro.disconnect()
  }, [dockVisible, dockKey])

  // keep the dock above the on-screen keyboard (iOS does not resize the layout viewport)
  useEffect(() => {
    const vv = window.visualViewport
    const app = appRef.current
    if (!vv || !app) return
    const on = () => {
      if (window.innerHeight - vv.height > 120) {
        app.style.height = `${vv.height}px`
        app.style.transform = `translateY(${vv.offsetTop}px)`
      } else {
        app.style.height = ''
        app.style.transform = ''
      }
    }
    vv.addEventListener('resize', on)
    vv.addEventListener('scroll', on)
    return () => {
      vv.removeEventListener('resize', on)
      vv.removeEventListener('scroll', on)
    }
  }, [])

  const terminal = cur === 'thanks' || cur === DONE_ID
  const showBack = running && cur !== 'welcome' && !terminal
  const showProgress = running && cur !== 'welcome' && !terminal
  const progress = showProgress ? progressAt(cur, state.answers) : null
  const fraction = !chatting || cur === 'welcome' ? 0 : terminal || state.phase === 'under18' ? (terminal ? 1 : 0) : (progress?.fraction ?? 0)
  const label = progress
    ? progress.secondsLeft <= 60
      ? t(COPY.lessThanMin, lang)
      : t(COPY.minLeft, lang).replace('{n}', String(Math.ceil(progress.secondsLeft / 60)))
    : ''

  const head = state.phase === 'boot' ? null : (
    <div className="sv-head">
      <div className="sv-blob sv-blob--brume sv-blob--sm">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/survey/location.svg" alt="" width={72} height={72} />
      </div>
      <h1 className="sv-h sv-h--m sv-center">{t(COPY.welcome.title, lang)}</h1>
      <p className="sv-lead">{t(COPY.welcome.lead, lang)}</p>
    </div>
  )

  return (
    <div className="sv-root">
      <aside className="sv-side">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img className="sv-side-mark" src="/survey/app-icon.svg" alt="" width={48} height={48} />
        <p className="sv-side-title">{t(COPY.welcome.title, lang)}</p>
        <p className="sv-side-lead">{t(COPY.welcome.lead, lang)}</p>
      </aside>
      <div className="sv-app" ref={appRef}>
        <header className="sv-header">
          <div className="sv-header-side">
            {showBack ? (
              <button type="button" className="sv-iconbtn" onClick={back} aria-label={t(COPY.back, lang)}>
                <ArrowLeft />
              </button>
            ) : (
              // eslint-disable-next-line @next/next/no-img-element
              <img className="sv-mark" src="/survey/app-icon.svg" alt="" width={32} height={32} />
            )}
          </div>
          <p className="sv-progress-label" aria-live="polite">{label}</p>
          <div className="sv-header-side sv-header-side--end">
            {state.phase !== 'boot' ? <LangToggle lang={lang} onChange={sv.setLang} /> : null}
          </div>
        </header>
        <div className="sv-progress" aria-hidden="true">
          <span style={{ transform: `scaleX(${fraction})` }} />
        </div>
        {state.phase === 'resume' ? (
          <div className="sv-slide">
            <Resume lang={lang} onChoose={sv.resume} />
          </div>
        ) : (
          <Thread items={items} ctx={ctx} dockH={dockH} head={head} />
        )}
        {dockVisible ? (
          <div className="sv-dock" ref={dockRef} key={dockKey}>
            <Dock
              id={cur}
              screen={screen}
              ctx={ctx}
              sub={sub}
              onStep={onStep}
              start={{ busy: state.startBusy, error: state.startError, run: () => sv.start(document.querySelector<HTMLInputElement>('.sv-trap input[name="website"]')?.value ?? '') }}
            />
          </div>
        ) : null}
      </div>
    </div>
  )
}
