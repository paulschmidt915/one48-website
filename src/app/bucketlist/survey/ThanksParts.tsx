'use client'

import { useEffect, useRef, useState } from 'react'
import { fetchStats, type Aggregate } from './api'
import { COPY, DESCRIBES, SCREENS, TENSIONS, TOP_IDS, type Lang } from '@/lib/survey/definition'
import { UI } from './copy'
import { Share } from './icons'
import { Button, Meter, num1, t, type Ctx } from './ui'

const phone = SCREENS.find((s) => s.kind === 'pair')

function optionLabel(key: string, id: unknown, lang: Lang): string | null {
  if (!phone || phone.kind !== 'pair' || typeof id !== 'string') return null
  const part = phone.parts.find((p) => p.key === key)
  const o = part?.options.find((x) => x.id === id)
  return o ? o.label[lang] : null
}

export function Result({ ctx }: { ctx: Ctx }) {
  const { lang, answers } = ctx
  const idx = TOP_IDS.indexOf(answers.top1 as (typeof TOP_IDS)[number])
  const row = idx >= 0 ? TENSIONS[idx] : null
  const rating = row && typeof answers[row.key] === 'number' ? (answers[row.key] as number) : null
  const saved = optionLabel('saved_n', answers.saved_n, lang)
  const visited = optionLabel('visited_share', answers.visited_share, lang)
  return (
    <>
      {row ? (
        <section className="sv-result">
          <h2 className="sv-eyebrow">{t(COPY.result.topProblem, lang)}</h2>
          <p className="sv-statement">{t(row.text, lang)}</p>
          {rating ? (
            <>
              <h2 className="sv-eyebrow sv-eyebrow--gap">{t(COPY.result.tension, lang)}</h2>
              <Meter value={rating} label={t(DESCRIBES.labels[rating - 1], lang)} />
              <p className="sv-meter-label">{t(DESCRIBES.labels[rating - 1], lang)}</p>
            </>
          ) : null}
        </section>
      ) : null}
      {saved && visited ? (
        <section className="sv-result">
          <h2 className="sv-eyebrow">{t(COPY.result.saved, lang)}</h2>
          <div className="sv-duo">
            <div>
              <p className="sv-big">{saved}</p>
              <p className="sv-cap">{t(UI.saved, lang)}</p>
            </div>
            <div>
              <p className="sv-big">{visited}</p>
              <p className="sv-cap">{t(UI.visited, lang)}</p>
            </div>
          </div>
        </section>
      ) : null}
    </>
  )
}

export function Everyone({ ctx, agg }: { ctx: Ctx; agg: Aggregate }) {
  const { lang, answers } = ctx
  return (
    <section className="sv-result">
      <h2 className="sv-eyebrow">{t(COPY.thanks.group, lang)}</h2>
      <ul className="sv-cmp">
        {TENSIONS.map((r) => {
          const all = agg.tension?.[r.key]
          const mine = typeof answers[r.key] === 'number' ? (answers[r.key] as number) : undefined
          if (typeof all !== 'number') return null
          return (
            <li key={r.key}>
              <p className="sv-cmp-text">{t(r.text, lang)}</p>
              {mine !== undefined ? (
                <div className="sv-bar">
                  <span className="sv-bar-name">{t(COPY.thanks.you, lang)}</span>
                  <span className="sv-bar-track"><span className="sv-bar-fill sv-bar-fill--you" style={{ width: `${(mine / 5) * 100}%` }} /></span>
                  <span className="sv-bar-num">{num1(mine, lang)}</span>
                </div>
              ) : null}
              <div className="sv-bar">
                <span className="sv-bar-name">{t(COPY.thanks.group, lang)}</span>
                <span className="sv-bar-track"><span className="sv-bar-fill" style={{ width: `${(all / 5) * 100}%` }} /></span>
                <span className="sv-bar-num">{num1(all, lang)}</span>
              </div>
            </li>
          )
        })}
      </ul>
    </section>
  )
}

export function ShareButton({ ctx }: { ctx: Ctx }) {
  const { lang } = ctx
  const [copied, setCopied] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current) }, [])

  const share = async () => {
    // the shared link carries the source tag (or "share"), never the respondent's token
    const url = `${window.location.origin}/bucketlist/survey?s=${ctx.src || 'share'}`
    const text = t(COPY.thanks.shareText, lang)
    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({ text, url })
        return
      } catch (e) {
        if ((e as Error)?.name === 'AbortError') return
      }
    }
    let ok = false
    try {
      await navigator.clipboard.writeText(url)
      ok = true
    } catch {
      try {
        const ta = document.createElement('textarea')
        ta.value = url
        ta.setAttribute('readonly', '')
        ta.style.position = 'fixed'
        ta.style.opacity = '0'
        document.body.appendChild(ta)
        ta.select()
        ok = document.execCommand('copy')
        document.body.removeChild(ta)
      } catch { /* nothing else to try */ }
    }
    if (ok) {
      setCopied(true)
      if (timer.current) clearTimeout(timer.current)
      timer.current = setTimeout(() => setCopied(false), 2200)
    }
  }
  return (
    <div className="sv-share">
      <Button kind="secondary" onClick={() => void share()}>
        <Share />
        {t(COPY.thanks.share, lang)}
      </Button>
      <p className="sv-note sv-note--center" role="status" aria-live="polite">{copied ? t(COPY.thanks.copied, lang) : ' '}</p>
    </div>
  )
}


/** The comparison with everyone, only once enough people have finished (completed >= 20). */
export function useAggregate(): Aggregate | null {
  const [agg, setAgg] = useState<Aggregate | null>(null)
  useEffect(() => {
    let live = true
    void fetchStats().then((a) => { if (live) setAgg(a) })
    return () => { live = false }
  }, [])
  return agg && agg.completed >= 20 && agg.tension ? agg : null
}
