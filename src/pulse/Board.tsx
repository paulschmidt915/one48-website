'use client'

import { useEffect, useMemo, useState } from 'react'
import RollLink from '@/components/RollLink'
import type { Post, Pulse } from './data'
import { ago, dayKey, dayLabel } from './format'
import { labName, labs } from './sources'
import { leaderboardUrl, papersUrl, type Paper, type Ranked } from './stats'

const step = 24

export default function Board({ data }: { data: Pulse }) {
  // Times are relative to when the data was gathered until the browser takes over.
  const [now, setNow] = useState(() => Date.parse(data.at))
  const [since, setSince] = useState(0)

  useEffect(() => {
    // "New" means newer than the last visit; a reload in the same session keeps the same mark.
    let s = Number(sessionStorage.getItem('pulse:since'))
    if (!s) {
      s = Number(localStorage.getItem('pulse:seen')) || Date.now()
      sessionStorage.setItem('pulse:since', String(s))
    }
    setSince(s)
    localStorage.setItem('pulse:seen', String(Date.now()))
    setNow(Date.now())
    const tick = setInterval(() => setNow(Date.now()), 60_000)
    return () => clearInterval(tick)
  }, [])

  return (
    <main className="pulse">
      <header className="pulse-top">
        <RollLink href="/">one48</RollLink>
      </header>

      <h1 className="pulse-title">
        AI Pulse<span className="pulse-beat" aria-hidden />
      </h1>

      <div className="pulse-layout">
        <News posts={data.posts} now={now} since={since} />
        <div className="pulse-aside">
          <Leaderboard rows={data.boards.leaderboard} />
          <Papers rows={data.boards.papers} />
        </div>
      </div>
    </main>
  )
}

function Bucket({ title, href, unit, children, className }: { title: string; href?: string; unit?: string; children?: React.ReactNode; className?: string }) {
  return (
    <section className={`bucket ${className ?? ''}`}>
      <h2 className="bucket-head">
        {href ? (
          <a href={href} target="_blank" rel="noopener noreferrer">
            {title}
            <span className="bucket-arrow" aria-hidden>
              ↗
            </span>
          </a>
        ) : (
          title
        )}
        {unit && <span className="bucket-unit">{unit}</span>}
      </h2>
      {children}
    </section>
  )
}

// ───────── Lab news: newest first, by day, with what each post says ─────────

function News({ posts, now, since }: { posts: Post[]; now: number; since: number }) {
  const [lab, setLab] = useState<string | null>(null)
  const [shown, setShown] = useState(step)
  const present = useMemo(() => labs.filter((l) => posts.some((p) => p.lab === l.id)), [posts])
  const list = lab ? posts.filter((p) => p.lab === lab || p.also?.includes(lab)) : posts
  const visible = list.slice(0, shown)

  const days: { key: string; date: string; posts: Post[] }[] = []
  for (const p of visible) {
    const k = dayKey(p.date!)
    if (days.at(-1)?.key !== k) days.push({ key: k, date: p.date!, posts: [] })
    days.at(-1)!.posts.push(p)
  }

  const pick = (id: string | null) => {
    setLab(id)
    setShown(step)
  }

  return (
    <Bucket title="Lab news" className="bucket-news">
      <div className="pn-labs" role="group" aria-label="Lab">
        <button type="button" aria-pressed={lab === null} onClick={() => pick(null)}>
          All
        </button>
        {present.map((l) => (
          <button type="button" key={l.id} aria-pressed={lab === l.id} onClick={() => pick(lab === l.id ? null : l.id)}>
            {l.name}
          </button>
        ))}
      </div>

      {days.map((d) => (
        <div key={d.key} className="pn-day">
          <h3 suppressHydrationWarning>{dayLabel(d.date, now)}</h3>
          <ol>
            {d.posts.map((p) => (
              <li key={p.id} data-new={(since > 0 && Date.parse(p.date!) > since) || undefined}>
                <a href={p.url} target="_blank" rel="noopener noreferrer" className="pn-post">
                  <span className="pn-meta">
                    <span className="pn-lab">{labName[p.lab]}</span>
                    {p.also && <span className="pn-also">+ {p.also.map((a) => labName[a]).join(', ')}</span>}
                    <time dateTime={p.date ?? undefined} suppressHydrationWarning>
                      {ago(p.date, now)}
                    </time>
                  </span>
                  <span className="pn-title">{p.title}</span>
                  {p.summary && <span className="pn-summary">{p.summary}</span>}
                </a>
              </li>
            ))}
          </ol>
        </div>
      ))}

      {list.length > shown && (
        <button type="button" className="pn-more" onClick={() => setShown(shown + step)}>
          Show more
        </button>
      )}
    </Bucket>
  )
}

// ───────── Leaderboard: Epoch Capabilities Index ─────────

function Leaderboard({ rows }: { rows: Ranked[] | null }) {
  const [open, setOpen] = useState(false)
  if (!rows) return <Bucket title="Leaderboard" href={leaderboardUrl} />
  const list = (open ? rows.filter((r) => r.open) : rows).slice(0, 10)
  // The scale starts a little below the last model shown, so the differences at the top stay visible.
  const lo = Math.min(...list.map((r) => r.low)) - 2
  const hi = Math.max(...list.map((r) => r.high))
  const at = (v: number) => ((v - lo) / (hi - lo)) * 100
  return (
    <Bucket title="Leaderboard" href={leaderboardUrl} unit="Epoch Capabilities Index" className="bucket-board">
      <div className="pb-seg" role="group" aria-label="Models">
        <button type="button" aria-pressed={!open} onClick={() => setOpen(false)}>
          All
        </button>
        <button type="button" aria-pressed={open} onClick={() => setOpen(true)}>
          Open weights
        </button>
      </div>
      <ol className="pb-list">
        {list.map((r, i) => (
          <li key={r.model} title={`${r.model} (${r.org}): ${r.score.toFixed(1)}, 90% interval ${r.low.toFixed(1)}–${r.high.toFixed(1)}`}>
            <span className="pb-rank">{i + 1}</span>
            <span className="pb-name">
              {r.model}
              <span className="pb-org">{r.org}</span>
            </span>
            <span className="pb-score">{r.score.toFixed(1)}</span>
            <span className="pb-track" aria-hidden>
              <span className="pb-range" style={{ left: `${at(r.low)}%`, width: `${at(r.high) - at(r.low)}%` }} />
              <span className="pb-dot" style={{ left: `${at(r.score)}%` }} />
            </span>
          </li>
        ))}
      </ol>
    </Bucket>
  )
}

// ───────── Papers of the day ─────────

function Papers({ rows }: { rows: Paper[] | null }) {
  return (
    <Bucket title="Papers" href={papersUrl} className="bucket-papers">
      {rows && (
        <ol className="pp-list">
          {rows.map((p) => (
            <li key={p.url}>
              <a href={p.url} target="_blank" rel="noopener noreferrer" className="pp-paper">
                <span className="pp-title">{p.title}</span>
                <span className="pp-votes" title="Upvotes on Hugging Face">
                  ▲ {p.upvotes}
                </span>
                {p.summary && <span className="pp-summary">{p.summary}</span>}
              </a>
            </li>
          ))}
        </ol>
      )}
    </Bucket>
  )
}
