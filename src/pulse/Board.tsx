'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import RollLink from '@/components/RollLink'
import type { Post, Pulse } from './data'
import { ago } from './format'
import { Frontier, Plans, Quote, Status } from './Cards'
import { BestFor, Changes, Lead, Lineups } from './Insights'
import { labName, labs } from './sources'
import { leaderboardUrl, type Ranked } from './stats'
import { Bucket } from './ui'

/** Posts shown at first, and added per click. */
const first = 6
const step = 12

const jumps = [
  { id: 'leads', name: 'Leaders' },
  { id: 'best', name: 'Best for' },
  { id: 'price', name: 'Price' },
  { id: 'plans', name: 'Plans' },
  { id: 'labs', name: 'Labs' },
  { id: 'news', name: 'News' },
]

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

      <nav className="pulse-jump" aria-label="Sections">
        {jumps.map((j) => (
          <a key={j.id} href={`#${j.id}`}>
            {j.name}
          </a>
        ))}
      </nav>

      <div className="pulse-layout">
        {data.models && (
          <>
            <Lead data={data.models} now={now} />
            <Changes data={data.models} posts={data.posts} now={now} />
            <BestFor data={data.models} />
            <Frontier data={data.models} />
          </>
        )}
        <Status initial={data.status} now={now} />
        {data.quote && <Quote quote={data.quote} />}
        <Plans ranks={data.leaderboard} />
        {data.models && <Lineups data={data.models} />}
        <News posts={data.posts} now={now} since={since} />
        <Leaderboard rows={data.leaderboard} />
      </div>
    </main>
  )
}

// ───────── Lab news: newest first, by day, with what each post says ─────────

function News({ posts, now, since }: { posts: Post[]; now: number; since: number }) {
  const [lab, setLab] = useState<string | null>(null)
  const [shown, setShown] = useState(first)
  const present = useMemo(() => labs.filter((l) => posts.some((p) => p.lab === l.id)), [posts])
  const list = lab ? posts.filter((p) => p.lab === lab || p.also?.includes(lab)) : posts
  const visible = list.slice(0, shown)

  const pick = (id: string | null) => {
    setLab(id)
    setShown(first)
  }

  return (
    <Bucket title="Lab news" className="bucket-news" id="news">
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

      <ol className="pn-list">
            {visible.map((p) => (
              <li key={p.id} data-new={(since > 0 && Date.parse(p.date!) > since) || undefined}>
                <div className="pn-post">
                <a href={p.url} target="_blank" rel="noopener noreferrer" className="pn-link">
                  <span className="pn-meta">
                    <span className="pn-lab">{labName[p.lab]}</span>
                    {p.also && <span className="pn-also">+ {p.also.map((a) => labName[a]).join(', ')}</span>}
                    <time dateTime={p.date ?? undefined} suppressHydrationWarning>
                      {ago(p.date, now)}
                    </time>
                  </span>
                  <span className="pn-title">{p.title}</span>
                </a>
                {p.summary && <Summary text={p.summary} />}
                </div>
              </li>
            ))}
      </ol>

      {list.length > shown && (
        <button type="button" className="pn-more" onClick={() => setShown(shown + step)}>
          Show more
        </button>
      )}
    </Bucket>
  )
}

/** Three lines of the summary; a tap shows the rest. */
function Summary({ text }: { text: string }) {
  const ref = useRef<HTMLButtonElement>(null)
  const [open, setOpen] = useState(false)
  const [long, setLong] = useState(false)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    // Measured only while cut: the text is long when it does not fit in three lines.
    const check = () => el.getAttribute('aria-expanded') !== 'true' && setLong(el.scrollHeight > el.clientHeight + 1)
    check()
    const ro = new ResizeObserver(check)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  const can = long || open
  return (
    <button
      ref={ref}
      type="button"
      className={`pn-summary ${open ? 'is-open' : ''} ${can ? 'is-long' : ''}`}
      aria-expanded={can ? open : undefined}
      tabIndex={can ? 0 : -1}
      onClick={() => can && setOpen(!open)}
    >
      {text}
    </button>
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
