'use client'

import { useLayoutEffect, useRef, useState } from 'react'
import { COPY, CHAT_COPY, type Lang } from '@/lib/survey/definition'
import type { Item } from './chat'
import { reducedMotion } from './flow'
import { CONCEPT_ICONS } from './icons'
import { Everyone, Result, useAggregate } from './ThanksParts'
import { t, type Ctx } from './ui'

function Avatar({ show }: { show: boolean }) {
  return (
    <span className="sv-avatar" aria-hidden="true">
      {show ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src="/survey/app-icon.svg" alt="" width={28} height={28} />
      ) : null}
    </span>
  )
}

function Cards({ screen, lang }: { screen: Extract<Item, { type: 'cards' }>['screen']; lang: Lang }) {
  const track = useRef<HTMLUListElement>(null)
  const [index, setIndex] = useState(0)
  const onScroll = () => {
    const el = track.current
    const card = el?.children[0] as HTMLElement | undefined
    if (!el || !card) return
    setIndex(Math.max(0, Math.min(screen.cards.length - 1, Math.round(el.scrollLeft / (card.offsetWidth + 12)))))
  }
  const goTo = (i: number) => {
    const el = track.current
    const card = el?.children[i] as HTMLElement | undefined
    if (el && card) el.scrollTo({ left: card.offsetLeft - 16, behavior: reducedMotion() ? 'auto' : 'smooth' })
  }
  return (
    <div className="sv-cardsmsg">
      <ul className="sv-cards" ref={track} onScroll={onScroll} aria-label={t(screen.intro, lang)}>
        {screen.cards.map((c, i) => {
          const Icon = CONCEPT_ICONS[c.icon]
          return (
            <li key={c.icon} className="sv-card" aria-label={`${i + 1} / ${screen.cards.length}`}>
              <span className="sv-card-icon"><Icon /></span>
              <h2 className="sv-card-title">{t(c.title, lang)}</h2>
              <p className="sv-card-text">{t(c.text, lang)}</p>
            </li>
          )
        })}
      </ul>
      <div className="sv-dots">
        {screen.cards.map((c, i) => (
          <button key={c.icon} type="button" className={`sv-dot${i === index ? ' is-active' : ''}`} aria-label={`${i + 1} / ${screen.cards.length}`} aria-current={i === index} onClick={() => goTo(i)}>
            <span />
          </button>
        ))}
      </div>
    </div>
  )
}

function ThanksBlock({ ctx }: { ctx: Ctx }) {
  const agg = useAggregate()
  const { lang } = ctx
  return (
    <div className="sv-thanksmsg" data-anchor>
      <div className="sv-thanks-art">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/survey/empty.svg" alt="" width={104} height={104} />
      </div>
      <div className="sv-bot-block">
        <h2 className="sv-h sv-h--s2">{t(COPY.thanks.title, lang)}</h2>
        <p className="sv-body">{t(COPY.thanks.lead, lang)}</p>
      </div>
      <Result ctx={ctx} />
      {agg ? <Everyone ctx={ctx} agg={agg} /> : null}
    </div>
  )
}

export function Typing({ lang }: { lang: Lang }) {
  return (
    <span className="sv-typing" role="status" aria-label={t(CHAT_COPY.typing, lang)}>
      <i /><i /><i />
    </span>
  )
}

/** The scrolling thread. New bubbles slide in; the view follows the newest one (or the start of a long block). */
export default function Thread({ items, ctx, dockH, head }: { items: Item[]; ctx: Ctx; dockH: number; head: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  const prevKeys = useRef<string[] | null>(null)
  const { lang } = ctx

  const keys = items.map((i) => i.key)
  const sig = keys.join('|')
  const stick = useRef(true)
  const anchored = useRef(false)

  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const prev = prevKeys.current
    prevKeys.current = keys
    const smooth = !reducedMotion() && prev !== null
    let top = el.scrollHeight - el.clientHeight
    anchored.current = false
    stick.current = true
    if (keys[keys.length - 1] === 'thanks:offer') {
      const anchor = el.querySelector<HTMLElement>('[data-anchor]')
      if (anchor) {
        top = Math.min(top, anchor.getBoundingClientRect().top - el.getBoundingClientRect().top + el.scrollTop - 12)
        anchored.current = top < el.scrollHeight - el.clientHeight
      }
    }
    el.scrollTo({ top: Math.max(0, top), behavior: smooth ? 'smooth' : 'auto' })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sig])

  // the dock grows or shrinks: keep following the newest bubble unless the person scrolled away
  useLayoutEffect(() => {
    const el = ref.current
    if (el && stick.current && !anchored.current) el.scrollTo({ top: el.scrollHeight, behavior: 'auto' })
  }, [dockH])

  const onUserScroll = () => {
    const el = ref.current
    if (!el) return
    stick.current = el.scrollHeight - el.clientHeight - el.scrollTop < 60
    if (!stick.current) anchored.current = true
  }

  return (
    <div className="sv-thread" ref={ref} role="log" aria-live="polite" aria-relevant="additions" onWheel={onUserScroll} onTouchMove={onUserScroll} style={{ paddingBottom: dockH + 16 }}>
      {head}
      {items.map((it, i) => {
        const prev = items[i - 1]
        const isBot = it.type === 'bot' || it.type === 'typing' || it.type === 'cards' || it.type === 'thanks'
        const prevBot = prev ? prev.type === 'bot' || prev.type === 'typing' || prev.type === 'cards' || prev.type === 'thanks' : false
        // a full-width block (cards, thanks) has no avatar, so the bubble after it starts a new run
        const runStart = isBot && (!prevBot || prev?.type === 'cards' || prev?.type === 'thanks')
        const gap = prev && isBot !== prevBot ? ' sv-gap' : ''
        switch (it.type) {
          case 'user':
            return (
              <div key={it.key} className={`sv-msg sv-msg--user${gap}`}>
                <p className={`sv-bubble sv-bubble--user${it.muted ? ' is-muted' : ''}`}>{it.text}</p>
              </div>
            )
          case 'typing':
            return (
              <div key={it.key} className={`sv-msg sv-msg--bot${gap}`}>
                <Avatar show={runStart} />
                <div className="sv-bubble sv-bubble--bot sv-bubble--typing"><Typing lang={lang} /></div>
              </div>
            )
          case 'cards':
            return (
              <div key={it.key} className={`sv-msg sv-msg--full${gap}`}>
                <Cards screen={it.screen} lang={lang} />
              </div>
            )
          case 'thanks':
            return (
              <div key={it.key} className={`sv-msg sv-msg--full${gap}`}>
                <ThanksBlock ctx={ctx} />
              </div>
            )
          case 'bot':
            return (
              <div key={it.key} className={`sv-msg sv-msg--bot${gap}`}>
                <Avatar show={runStart} />
                <div className={`sv-bubble sv-bubble--bot${it.tone === 'tint' ? ' is-tint' : ''}`}>
                  <p className="sv-bubble-text">{it.text}</p>
                  {it.hint ? <p className="sv-bubble-hint">{it.hint}</p> : null}
                </div>
              </div>
            )
        }
      })}
    </div>
  )
}
