'use client'

// Price against strength, whether the services work right now, the quote of the week, and the plans.

import { useEffect, useState } from 'react'
import { ago } from './format'
import { maker } from './makers'
import type { Model, Models } from './models'
import { apps, checked, levelName, levels, others, type Level as PlanLevel } from './plans'
import type { Ranked } from './stats'
import type { Level, Status as StatusData } from './status'
import type { Quote as QuoteData } from './summarize'
import { Bucket, Dot, Icon, labColor, labLabel, price, shortDate, useSize } from './ui'

const blended = (p: { in: number; out: number }) => (3 * p.in + p.out) / 4
const eciUrl = 'https://epoch.ai/benchmarks/eci'

// ───────── Price against strength ─────────

const money = (n: number) => (n >= 1 ? `$${+n.toFixed(n >= 10 ? 0 : 1)}` : `$${+n.toFixed(2)}`)

/** Every current model by price and Capabilities Index; the line is the best you get for each budget. */
export function Frontier({ data }: { data: Models }) {
  const [ref, { w, h }] = useSize<HTMLDivElement>()
  const [hover, setHover] = useState<string | null>(null)
  const list = data.frontier.models.map((n) => data.models[n]).filter((m) => m?.price && m.eci !== null)
  const best = new Set(data.frontier.best)
  if (list.length < 3) return null

  const narrow = w < 520
  const m = { l: 34, r: 16, t: 14, b: 26 }
  const pw = Math.max(1, w - m.l - m.r)
  const ph = Math.max(1, h - m.t - m.b)
  const prices = list.map((x) => blended(x.price!))
  const lx0 = Math.log10(Math.min(...prices) / 1.5)
  const lx1 = Math.log10(Math.max(...prices) * 1.5)
  const scores = list.map((x) => x.eci!)
  const lo = Math.floor((Math.min(...scores) - 2) / 5) * 5
  const hi = Math.ceil((Math.max(...scores) + 2) / 5) * 5
  const x = (p: number) => m.l + ((Math.log10(p) - lx0) / (lx1 - lx0)) * pw
  const y = (v: number) => m.t + ((hi - v) / (hi - lo)) * ph

  const front = list.filter((x) => best.has(x.name))
  let path = ''
  front.forEach((f, i) => {
    const px = x(blended(f.price!)).toFixed(1)
    const py = y(f.eci!).toFixed(1)
    path += i === 0 ? `M${px},${py}` : `H${px}V${py}`
  })
  path += `H${m.l + pw}`

  // Names beside the frontier models, to the left, where no model can be (it would be cheaper and stronger).
  const placed: { x0: number; x1: number; y0: number; y1: number }[] = []
  const labels: { name: string; x: number; y: number; anchor: 'start' | 'end' }[] = []
  for (const f of [...front].reverse()) {
    const px = x(blended(f.price!))
    const py = y(f.eci!)
    const tw = f.name.length * 6.1
    for (const [anchor, lx, ly] of [
      ['end', px - 8, py - 8],
      ['end', px - 9, py + 4],
      ['start', px + 8, py - 8],
    ] as const) {
      const box = { x0: anchor === 'end' ? lx - tw : lx, x1: anchor === 'end' ? lx : lx + tw, y0: ly - 10, y1: ly + 3 }
      if (box.x0 < 0 || box.x1 > w || box.y0 < 0) continue
      if (placed.some((b) => b.x0 < box.x1 && box.x0 < b.x1 && b.y0 < box.y1 && box.y0 < b.y1)) continue
      placed.push(box)
      labels.push({ name: f.name, x: lx, y: ly, anchor })
      break
    }
  }

  const xTicks = [0.03, 0.1, 0.3, 1, 3, 10, 30, 100, 300].filter((t) => Math.log10(t) >= lx0 && Math.log10(t) <= lx1 && (!narrow || ![0.3, 3, 30].includes(t)))
  const yTicks: number[] = []
  for (let v = lo; v <= hi; v += hi - lo > 30 ? 10 : 5) yTicks.push(v)

  // The legend lists the colours drawn; labs without a colour share grey.
  const labs = [...new Set(list.map((x) => (x.lab && maker[x.lab]?.color ? x.lab : 'other')))].sort(
    (a, b) => (a === 'other' ? 1 : b === 'other' ? -1 : 0),
  )

  const pick = (e: React.PointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect()
    const px = e.clientX - r.left
    const py = e.clientY - r.top
    let near: { n: string; d: number } | null = null
    for (const mdl of list) {
      const d = Math.hypot(x(blended(mdl.price!)) - px, y(mdl.eci!) - py)
      if (d < 22 && (!near || d < near.d)) near = { n: mdl.name, d }
    }
    setHover(near?.n ?? null)
  }

  const tip = hover ? data.models[hover] : null
  // For a model off the line: the frontier model that is at least as strong for less.
  const better = tip && !best.has(tip.name) ? front.find((f) => f.eci! >= tip.eci! && blended(f.price!) <= blended(tip.price!)) : null

  return (
    <Bucket title="Price vs. strength" href={eciUrl} unit="Index by $ per 1M tokens" className="bucket-frontier" id="price">
      <ul className="pv-legend">
        {labs.map((l) => (
          <li key={l}>
            <Dot lab={l === 'other' ? null : l} />
            {l === 'other' ? 'Other labs' : labLabel(l)}
          </li>
        ))}
        <li>
          <span className="pv-ring" aria-hidden />
          Open weights
        </li>
      </ul>
      <div ref={ref} className="pv-chart">
        {w > 0 && h > 0 && (
          <svg width={w} height={h} onPointerMove={pick} onPointerLeave={() => setHover(null)} role="img" aria-label="Current AI models by price and Epoch Capabilities Index, with the best model for each budget">
            {yTicks.map((v) => (
              <g key={v}>
                <line x1={m.l} x2={m.l + pw} y1={y(v)} y2={y(v)} className="pl-grid" />
                <text x={m.l - 6} y={y(v)} dy="0.32em" textAnchor="end" className="pl-axis">
                  {v}
                </text>
              </g>
            ))}
            {xTicks.map((t) => (
              <text key={t} x={x(t)} y={h - 6} textAnchor="middle" className="pl-axis">
                {money(t)}
              </text>
            ))}
            <path d={path} className="pv-line" />
            {list.map((mdl) => {
              const on = best.has(mdl.name)
              const c = labColor(mdl.lab && maker[mdl.lab]?.color ? mdl.lab : null)
              return (
                <circle
                  key={mdl.name}
                  cx={x(blended(mdl.price!))}
                  cy={y(mdl.eci!)}
                  r={hover === mdl.name ? 6 : 4.5}
                  fill={mdl.open ? 'var(--pv-surface)' : c}
                  stroke={mdl.open ? c : 'var(--pv-surface)'}
                  strokeWidth={mdl.open ? 2 : 1.5}
                  opacity={on || hover === mdl.name ? 1 : 0.55}
                />
              )
            })}
            {labels.map((k) => (
              <text key={k.name} x={k.x} y={k.y} textAnchor={k.anchor} className="pv-label">
                {k.name}
              </text>
            ))}
          </svg>
        )}
        {tip && (
          <Tip model={tip} on={best.has(tip.name)} better={better ?? null} style={x(blended(tip.price!)) > w / 2 ? { right: w - x(blended(tip.price!)) + 14 } : { left: x(blended(tip.price!)) + 14 }} top={y(tip.eci!)} />
        )}
      </div>
    </Bucket>
  )
}

function Tip({ model, on, better, style, top }: { model: Model; on: boolean; better: Model | null; style: React.CSSProperties; top: number }) {
  return (
    <div className="pl-tip pv-tip" style={{ ...style, top: Math.max(0, top - 30) }}>
      <span className="pv-tip-name">
        <Dot lab={model.lab} />
        {model.name}
      </span>
      <span className="pv-tip-row">
        {labLabel(model.lab, model.org)}
        {model.open && ' · open weights'}
      </span>
      <span className="pv-tip-row">
        Index {model.eci!.toFixed(1)} · {price(model.price)}
      </span>
      {on ? (
        <span className="pv-tip-row pv-tip-on">Best for its price</span>
      ) : (
        better && <span className="pv-tip-row">{better.name}: as strong, for less</span>
      )}
    </div>
  )
}

// ───────── Status ─────────

const levelText: Record<Level, string> = { ok: 'Working', watch: 'Watching', degraded: 'Degraded', down: 'Outage' }
const refresh = 3 * 60_000

/** Whether the big AI services work right now; asks for a fresh reading every few minutes. */
export function Status({ initial, now }: { initial: StatusData; now: number }) {
  const [data, setData] = useState(initial)
  useEffect(() => {
    let live = true
    const load = () =>
      fetch('/api/pulse/status')
        .then((r) => (r.ok ? (r.json() as Promise<StatusData>) : null))
        .then((d) => live && d && setData(d))
        .catch(() => {})
    load()
    const t = setInterval(load, refresh)
    return () => {
      live = false
      clearInterval(t)
    }
  }, [])

  return (
    <Bucket title="Status" className="bucket-status">
      <ul className="ps-list">
        {data.services.map((s) => {
          const level = s.data?.level
          const issue = s.data?.incidents[0]
          return (
            <li key={s.lab}>
              <a href={s.url} target="_blank" rel="noopener noreferrer" className="ps-row">
                <span className="ps-name">
                  <Dot lab={s.lab} />
                  {s.name}
                </span>
                <span className={`ps-level ps-${level ?? 'none'}`}>
                  {level && <Icon name={level === 'ok' ? 'ok' : level === 'watch' ? 'watch' : 'alert'} />}
                  {level ? levelText[level] : 'No data'}
                </span>
                {issue && (
                  <span className="ps-issue" suppressHydrationWarning>
                    {issue.name} · {ago(issue.since, now)}
                  </span>
                )}
              </a>
            </li>
          )
        })}
      </ul>
      <p className="ps-at" suppressHydrationWarning>
        Checked {ago(data.at, now) === 'now' ? 'just now' : `${ago(data.at, now)} ago`}
      </p>
    </Bucket>
  )
}

// ───────── Quote of the week ─────────

export function Quote({ quote }: { quote: QuoteData }) {
  return (
    <Bucket title="Quote of the week" className="bucket-quote">
      <figure className="pq">
        <blockquote className="pq-text">
          <a href={quote.url} target="_blank" rel="noopener noreferrer">
            “{quote.text}”
          </a>
        </blockquote>
        <figcaption className="pq-who">
          <Dot lab={quote.lab} />
          <span>
            {quote.who}
            <span className="pq-role">
              {quote.role} · {shortDate(quote.date)}
            </span>
          </span>
        </figcaption>
      </figure>
    </Bucket>
  )
}

// ───────── Plans ─────────

const features: { key: 'research' | 'agent' | 'coding' | 'image' | 'video'; name: string }[] = [
  { key: 'research', name: 'Deep research' },
  { key: 'agent', name: 'Agent' },
  { key: 'coding', name: 'Coding' },
  { key: 'image', name: 'Images' },
  { key: 'video', name: 'Video' },
]

const dollars = (n: number) => (n === 0 ? 'Free' : Number.isInteger(n) ? `$${n}` : `$${n.toFixed(2)}`)

/** What each chat app gives at the same price; its strongest model ranked by Epoch's index. */
export function Plans({ ranks }: { ranks: Ranked[] | null }) {
  const [level, setLevel] = useState<PlanLevel>('mid')
  const place = new Map((ranks ?? []).map((r, i) => [r.model, i + 1]))
  const rows = apps.map((a) => {
    const p = a.plans[level]
    const strongest = [...p.models].sort((x, y) => (place.get(x) ?? 999) - (place.get(y) ?? 999))[0] ?? null
    return { a, p, strongest, rank: strongest ? (place.get(strongest) ?? null) : null }
  })
  const top = Math.min(...rows.map((r) => r.rank ?? 999))

  return (
    <Bucket title="Plans" unit={`Checked ${shortDate(checked)}`} className="bucket-plans" id="plans">
      <div className="pb-seg" role="group" aria-label="Price">
        {levels.map((l) => (
          <button type="button" key={l} aria-pressed={level === l} onClick={() => setLevel(l)}>
            {levelName[l]}
          </button>
        ))}
      </div>
      <div className="pp-grid">
        {rows.map(({ a, p, strongest, rank }) => (
          <article key={a.app} className="pp-app">
            <header className="pp-head">
              <a href={a.url} target="_blank" rel="noopener noreferrer" className="pp-name">
                <Dot lab={a.lab} />
                {a.app} <span className="pp-plan">{p.name}</span>
              </a>
              <span className="pp-price">
                {dollars(p.usd)}
                {p.usd > 0 && <span className="pp-per"> / month</span>}
              </span>
            </header>
            <div className="pp-model">
              <span className="pp-label">Strongest model</span>
              <span className="pp-value">
                {strongest ?? '–'}
                {rank && <span className={`tag ${rank === top ? 'tag-top' : ''}`}>#{rank}</span>}
              </span>
            </div>
            {features.map((f) => (
              <div key={f.key} className="pp-feat">
                <span className="pp-label">
                  <Icon name={f.key} />
                  {f.name}
                </span>
                <span className={`pp-value ${p[f.key] ? '' : 'pp-no'}`}>{p[f.key] ?? '–'}</span>
              </div>
            ))}
            <div className="pp-feat">
              <span className="pp-label">
                <Icon name="usage" />
                Usage
              </span>
              <span className="pp-value">{p.usage}</span>
            </div>
          </article>
        ))}
      </div>
      <p className="pp-others">
        {others.map((o, i) => (
          <span key={o.app}>
            {i > 0 && ' · '}
            <a href={o.url} target="_blank" rel="noopener noreferrer">
              {o.app}
            </a>{' '}
            {o.plan}
          </span>
        ))}
      </p>
    </Bucket>
  )
}
