'use client'

// Who leads, what changed, which model for which job, and every lab's line-up.

import { useState } from 'react'
import { maker } from './makers'
import type { Post } from './data'
import type { Line, Model, Models, Move, UseCase } from './models'
import { labMaker, labName } from './sources'
import { Bucket, Dot, Icon, labColor, labLabel, price, shortDate, tokens, useSize } from './ui'

const eciUrl = 'https://epoch.ai/benchmarks/eci'
const benchUrl = 'https://epoch.ai/benchmarks'
const day = 86400_000

// ───────── Who leads ─────────

export function Lead({ data, now }: { data: Models; now: number }) {
  const top = data.leader ? data.models[data.leader] : null
  return (
    <Bucket title="Who leads" href={eciUrl} unit="Epoch Capabilities Index" className="bucket-lead" id="leads">
      {top && (
        <p className="pl-hero">
          <span className="pl-lab">
            <Dot lab={top.lab} />
            {labLabel(top.lab, top.org)}
          </span>
          <span className="pl-model">
            {top.name}
            <span className="pl-since">#1 since {shortDate(top.date)}</span>
          </span>
        </p>
      )}
      <Chart lines={data.history} models={data.models} now={now} />
    </Bucket>
  )
}

const month = new Intl.DateTimeFormat('en-GB', { month: 'short', timeZone: 'UTC' })

/** Best score to date per lab, as steps: a step up is a new record model. */
function Chart({ lines, models, now }: { lines: Line[]; models: Record<string, Model>; now: number }) {
  // The chart fills the space its bucket has beside the list of changes.
  const [ref, { w, h }] = useSize<HTMLDivElement>()
  const [at, setAt] = useState<number | null>(null)
  const narrow = w < 520
  const m = { l: 30, r: narrow ? 92 : 112, t: 10, b: 24 }
  const pw = Math.max(1, w - m.l - m.r)
  const ph = h - m.t - m.b

  const t0 = Math.min(...lines.map((l) => Date.parse(l.points[0].date)))
  const t1 = now
  const ends = lines.map((l) => l.points.at(-1)!.eci)
  const hi = Math.ceil((Math.max(...ends) + 1) / 5) * 5
  const lo = Math.floor((Math.min(...ends) - 12) / 5) * 5
  const x = (t: number) => m.l + ((t - t0) / (t1 - t0)) * pw
  const y = (v: number) => m.t + ((hi - v) / (hi - lo)) * ph

  const path = (l: Line) => {
    const [p0, ...rest] = l.points
    let d = `M${x(Date.parse(p0.date)).toFixed(1)},${y(p0.eci).toFixed(1)}`
    for (const p of rest) d += `H${x(Date.parse(p.date)).toFixed(1)}V${y(p.eci).toFixed(1)}`
    return d + `H${x(t1).toFixed(1)}`
  }

  // End labels, pushed apart so they never overlap.
  const labels = lines
    .map((l) => ({ id: l.id, y: y(l.points.at(-1)!.eci) }))
    .sort((a, b) => a.y - b.y)
  for (let i = 1; i < labels.length; i++) labels[i].y = Math.max(labels[i].y, labels[i - 1].y + 15)

  const yTicks: number[] = []
  for (let v = lo; v <= hi; v += hi - lo > 30 ? 10 : 5) yTicks.push(v)
  const xTicks: { t: number; label: string }[] = []
  const d0 = new Date(t0)
  for (let i = 1; i <= 13; i++) {
    const d = new Date(Date.UTC(d0.getUTCFullYear(), d0.getUTCMonth() + i, 1))
    if (d.getTime() > t1) break
    if (d.getUTCMonth() % (narrow ? 4 : 2) === 0)
      xTicks.push({ t: d.getTime(), label: d.getUTCMonth() === 0 ? `${month.format(d)} ’${String(d.getUTCFullYear()).slice(2)}` : month.format(d) })
  }

  const rows =
    at === null
      ? []
      : lines
          .map((l) => ({ id: l.id, p: [...l.points].reverse().find((p) => Date.parse(p.date) <= at) }))
          .filter((r) => r.p)
          .sort((a, b) => b.p!.eci - a.p!.eci)

  const move = (e: React.PointerEvent<SVGSVGElement>) => {
    const px = e.clientX - e.currentTarget.getBoundingClientRect().left
    setAt(Math.min(t1, Math.max(t0, t0 + ((px - m.l) / pw) * (t1 - t0))))
  }

  return (
    <div ref={ref} className="pl-chart">
      {w > 0 && h > 0 && (
        <svg width={w} height={h} onPointerMove={move} onPointerLeave={() => setAt(null)} role="img" aria-label="Best Epoch Capabilities Index score per lab over the last year">
          <defs>
            <clipPath id="pl-plot">
              <rect x={m.l} y={m.t - 4} width={pw + 4} height={ph + 4} />
            </clipPath>
          </defs>
          {yTicks.map((v) => (
            <g key={v}>
              <line x1={m.l} x2={m.l + pw} y1={y(v)} y2={y(v)} className="pl-grid" />
              <text x={m.l - 6} y={y(v)} dy="0.32em" textAnchor="end" className="pl-axis">
                {v}
              </text>
            </g>
          ))}
          {xTicks.map((k) => (
            <text key={k.t} x={x(k.t)} y={h - 6} textAnchor="middle" className="pl-axis">
              {k.label}
            </text>
          ))}
          <g clipPath="url(#pl-plot)">
            {lines.map((l) => (
              <path key={l.id} d={path(l)} fill="none" stroke={labColor(l.id)} strokeWidth={2} strokeLinejoin="round" />
            ))}
            {lines.flatMap((l) =>
              l.points
                .filter((p) => Date.parse(p.date) > t0)
                .map((p) => (
                  <circle key={l.id + p.model} cx={x(Date.parse(p.date))} cy={y(p.eci)} r={3.5} fill={labColor(l.id)} className="pl-dot" />
                )),
            )}
          </g>
          {labels.map((k) => (
            <g key={k.id} transform={`translate(${m.l + pw + 10},${k.y})`}>
              <circle r={3.5} cx={3} fill={labColor(k.id)} />
              <text x={11} dy="0.32em" className="pl-end">
                {labLabel(k.id)}
              </text>
            </g>
          ))}
          {at !== null && <line x1={x(at)} x2={x(at)} y1={m.t} y2={m.t + ph} className="pl-cross" />}
        </svg>
      )}
      {at !== null && rows.length > 0 && (
        <div className="pl-tip" style={x(at) > m.l + pw / 2 ? { right: w - x(at) + 12 } : { left: x(at) + 12 }}>
          <span className="pl-tip-date">{shortDate(new Date(at).toISOString())}</span>
          {rows.map((r) => (
            <span key={r.id} className="pl-tip-row">
              <Dot lab={r.id} />
              <span className="pl-tip-model">
                {r.p!.model}
                {r.id === 'open' && models[r.p!.model] && <span className="pl-tip-org"> {labLabel(models[r.p!.model].lab, models[r.p!.model].org)}</span>}
              </span>
              <span className="pl-tip-score">{r.p!.eci.toFixed(1)}</span>
            </span>
          ))}
        </div>
      )}
    </div>
  )
}

// ───────── What changed ─────────

type Change = Move | { kind: 'news'; date: string; post: Post }

/** New leaders from the data and the big stories from the news, newest first; then the shutdowns coming up. */
export function Changes({ data, posts, now }: { data: Models; posts: Post[]; now: number }) {
  const news: Change[] = posts
    .filter((p) => p.headline && p.date && now - Date.parse(p.date) < 45 * day)
    .map((p) => ({ kind: 'news', date: p.date!.slice(0, 10), post: p }))
  const recent = [...news, ...data.moves.filter((m) => m.kind === 'model')].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 7)
  const list: Change[] = [...recent, ...data.moves.filter((m) => m.kind === 'sunset').slice(0, 3)]
  return (
    <Bucket title="Changes" className="bucket-changes">
      <ol className="pc-list">
        {list.map((mv) => {
          if (mv.kind === 'news') {
            const p = mv.post
            return (
              <li key={`n${p.id}`} className="pc-item">
                <time dateTime={mv.date}>{shortDate(mv.date)}</time>
                <a href={p.url} target="_blank" rel="noopener noreferrer" className="pc-what pc-news">
                  <span className="pc-names">
                    <Dot lab={labMaker[p.lab] ?? null} />
                    {p.headline}
                  </span>
                  <span className="pc-source">{[p.lab, ...(p.also ?? [])].map((l) => labName[l]).join(' · ')} ↗</span>
                </a>
              </li>
            )
          }
          if (mv.kind === 'sunset') {
            const days = Math.ceil((Date.parse(mv.date) - now) / day)
            return (
              <li key={`s${mv.date}${mv.lab}`} className="pc-item">
                <time dateTime={mv.date}>{shortDate(mv.date)}</time>
                <span className="pc-what">
                  <span className="pc-names pc-off">
                    <Dot lab={mv.lab} />
                    {mv.models.slice(0, 3).join(', ')}
                    {mv.models.length > 3 && <span className="pc-more"> +{mv.models.length - 3}</span>}
                  </span>
                  <span className="pc-tags">
                    <span className="tag tag-off" suppressHydrationWarning>
                      {days > 1 ? `off in ${days} days` : days === 1 ? 'off tomorrow' : 'off'}
                    </span>
                  </span>
                </span>
              </li>
            )
          }
          const model = data.models[mv.model]
          const overall = mv.tops.includes('Overall') ? 1 : mv.rank
          return (
            <li key={`m${mv.date}${mv.model}`} className="pc-item">
              <time dateTime={mv.date}>{shortDate(mv.date)}</time>
              <span className="pc-what">
                <span className="pc-names">
                  <Dot lab={model?.lab ?? null} />
                  {mv.model}
                </span>
                <span className="pc-tags">
                  {overall && <span className={`tag ${overall === 1 ? 'tag-top' : ''}`}>#{overall} overall</span>}
                  {mv.tops
                    .filter((t) => t !== 'Overall')
                    .map((t) => (
                      <UseTag key={t} rank={1} use={data.useCases.find((u) => u.name === t)} />
                    ))}
                </span>
              </span>
            </li>
          )
        })}
      </ol>
    </Bucket>
  )
}

// ───────── Best for … ─────────

export function BestFor({ data }: { data: Models }) {
  const [open, setOpen] = useState<string | null>(null)
  return (
    <Bucket title="Best for" href={benchUrl} unit="Epoch AI benchmarks" className="bucket-best" id="best">
      <div className="pf-table" role="table">
        <div className="pf-head" role="row">
          <span role="columnheader" />
          <span role="columnheader">Best</span>
          <span role="columnheader">Best value</span>
          <span role="columnheader">Best open weights</span>
        </div>
        {data.useCases.map((u) => (
          <UseRow key={u.id} u={u} models={data.models} open={open === u.id} toggle={() => setOpen(open === u.id ? null : u.id)} />
        ))}
      </div>
    </Bucket>
  )
}

function UseRow({ u, models, open, toggle }: { u: UseCase; models: Record<string, Model>; open: boolean; toggle: () => void }) {
  const score = (n: string) => u.scores?.[n]
  const pick = (n: string | null, label: string) => {
    const mdl = n ? models[n] : null
    return (
      <span className="pf-pick" role="cell">
        <span className="pf-label">{label}</span>
        {mdl ? (
          <>
            <span className="pf-model">
              <Dot lab={mdl.lab} />
              {mdl.name}
            </span>
            <span className="pf-sub">
              {price(mdl.price)}
              {n !== u.best && score(n!) !== undefined && <span className="pf-rel"> · {Math.round(score(n!)! * 100)}%</span>}
            </span>
          </>
        ) : (
          <span className="pf-none">–</span>
        )}
      </span>
    )
  }
  const lo = Math.min(...u.ranking.map((r) => r.score)) - 0.04
  return (
    <div className={`pf-row ${open ? 'is-open' : ''}`} role="rowgroup">
      <button type="button" className="pf-line" role="row" aria-expanded={open} onClick={toggle}>
        <span className="pf-use" role="rowheader">
          <span className="pf-name">
            <Icon name={u.id} />
            {u.name}
          </span>
        </span>
        {pick(u.best, 'Best')}
        {pick(u.value, 'Value')}
        {pick(u.open, 'Open')}
        <span className="pf-chev" aria-hidden />
      </button>
      {open && (
        <div className="pf-more">
        <p className="pf-bench">Measured with {u.benchmarks.join(', ')}; 100% is the best model.</p>
        <ol className="pf-rank">
          {u.ranking.map((r, i) => {
            const mdl = models[r.model]
            return (
              <li key={r.model}>
                <span className="pf-i">{i + 1}</span>
                <span className="pf-model">
                  <Dot lab={mdl?.lab ?? null} />
                  {r.model}
                  {mdl?.open && <span className="tag">open</span>}
                </span>
                <span className="pf-bar" aria-hidden>
                  <span style={{ width: `${((r.score - lo) / (1 - lo)) * 100}%`, background: labColor(mdl?.lab ?? null) }} />
                </span>
                <span className="pf-pct">{Math.round(r.score * 100)}%</span>
                <span className="pf-price">{price(mdl?.price ?? null)}</span>
              </li>
            )
          })}
        </ol>
        </div>
      )}
    </div>
  )
}

// ───────── Every lab's line-up ─────────

const shown = 4

export function Lineups({ data }: { data: Models }) {
  const [all, setAll] = useState(false)
  // Where a model ranks in the use cases: shown when it is in the top 3.
  const ranks = new Map<string, { rank: number; use: UseCase }[]>()
  for (const u of data.useCases)
    u.ranking.slice(0, 3).forEach((r, i) => ranks.set(r.model, [...(ranks.get(r.model) ?? []), { rank: i + 1, use: u }]))
  const best = Math.max(...data.lineups.map((l) => data.models[l.models[0]]?.eci ?? 0))
  const floor = 140

  return (
    <Bucket title="Models by lab" unit="$ per 1M tokens, in / out" className="bucket-labs" id="labs">
      <div className="pm-grid">
        {data.lineups.map((l, i) => {
          const mk = maker[l.lab]
          return (
            // Past the first four, a lab waits for "All labs" (on phones every lab is in the row to swipe).
            <article key={l.lab} className={`pm-lab ${i >= shown && !all ? 'pm-later' : ''}`}>
              <header className="pm-head">
                <span className="pm-name">
                  <Dot lab={l.lab} />
                  {mk.name}
                </span>
                <a href={mk.appUrl} target="_blank" rel="noopener noreferrer" className="pm-app">
                  {mk.app} ↗
                </a>
              </header>
              <ol className="pm-models">
                {l.models.map((n) => {
                  const mdl = data.models[n]
                  const tags = (ranks.get(n) ?? []).sort((a, b) => a.rank - b.rank).slice(0, 3)
                  return (
                    <li key={n} className="pm-model">
                      <a href={mdl.url ?? undefined} target="_blank" rel="noopener noreferrer" className="pm-row">
                        <span className="pm-mname">{n}</span>
                        <span className="pm-price">{price(mdl.price)}</span>
                        <span className="pm-track" title={`Epoch Capabilities Index ${mdl.eci?.toFixed(1)}`} aria-hidden>
                          <span style={{ width: `${(((mdl.eci ?? floor) - floor) / (best - floor)) * 100}%`, background: labColor(l.lab) }} />
                        </span>
                        <span className="pm-ctx">{tokens(mdl.context)}</span>
                        {(tags.length > 0 || mdl.open) && (
                          <span className="pm-tags">
                            {tags.map((t) => (
                              <UseTag key={t.use.id} rank={t.rank} use={t.use} />
                            ))}
                            {mdl.open && <span className="tag">open</span>}
                          </span>
                        )}
                      </a>
                    </li>
                  )
                })}
              </ol>
            </article>
          )
        })}
      </div>
      {data.lineups.length > shown && (
        <button type="button" className="pn-more pm-all" onClick={() => setAll(!all)}>
          {all ? 'Fewer labs' : `All ${data.lineups.length} labs`}
        </button>
      )}
    </Bucket>
  )
}

/** "#1" with the use case's icon; its name shows on hover. */
function UseTag({ rank, use }: { rank: number; use: UseCase | undefined }) {
  if (!use) return null
  return (
    <span className={`tag tag-use ${rank === 1 ? 'tag-top' : ''}`} title={`#${rank} ${use.name}`}>
      <Icon name={use.id} />#{rank}
      <span className="tag-name">{use.name}</span>
    </span>
  )
}
