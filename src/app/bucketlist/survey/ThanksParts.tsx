'use client'

import { useEffect, useState } from 'react'
import { fetchStats, type Aggregate } from './api'
import { COPY, TENSIONS } from '@/lib/survey/definition'
import { num1, t, type Ctx } from './ui'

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
