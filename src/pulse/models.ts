// Which model for which job, who leads, and what changed. Built from Epoch AI's benchmark data (scores per
// model and benchmark, the Capabilities Index over time) and OpenRouter's model list (prices, context, shutdowns).

import { getCache } from '@vercel/functions'
import { strFromU8, unzipSync } from 'fflate'
import { csv, download, get, safe } from './http'
import { makerOf, makers as makerDefs, openLine } from './makers'
import { eciRows, type Ranked } from './stats'

// ───────── What the page gets ─────────

export type Model = {
  name: string
  lab: string | null
  org: string
  date: string
  eci: number | null
  open: boolean
  /** US$ per million tokens. */
  price: { in: number; out: number } | null
  context: number | null
  /** When the API stops serving it. */
  sunset: string | null
  url: string | null
}

export type UseCase = {
  id: string
  name: string
  benchmarks: string[]
  /** Best first. `score` is relative to the best model, which has 1. */
  ranking: { model: string; score: number }[]
  best: string | null
  /** The cheapest model within 10% of the best. */
  value: string | null
  open: string | null
  /** Scores of the three picks, which may rank below the list. */
  scores: Record<string, number>
}

export type Line = { id: string; points: { date: string; eci: number; model: string }[] }

export type Move =
  /** A new model: its place overall when it came in (top 5 only), and where it took #1 ("Overall" included). */
  | { kind: 'model'; date: string; model: string; rank: number | null; tops: string[] }
  | { kind: 'sunset'; date: string; lab: string; models: string[] }

export type Models = {
  models: Record<string, Model>
  leader: string | null
  history: Line[]
  useCases: UseCase[]
  /** Per lab, its current models from strongest to cheapest: none is both weaker and dearer than another. */
  lineups: { lab: string; models: string[] }[]
  moves: Move[]
  /** Every current model with a price and a Capabilities Index, and the ones no model beats on both. */
  frontier: { models: string[]; best: string[] }
}

// ───────── Use cases and the benchmarks that measure them ─────────

type Bench = { file: string; column: string; name: string }

const useCaseDefs: { id: string; name: string; bench: Bench[] }[] = [
  {
    id: 'coding',
    name: 'Coding',
    bench: [
      { file: 'cursorbench_external', column: 'Score', name: 'CursorBench' },
      { file: 'frontierswe_external', column: 'Score', name: 'FrontierSWE' },
      { file: 'frontiercode_external', column: 'Main score', name: 'FrontierCode' },
    ],
  },
  {
    id: 'agents',
    name: 'Agents & office work',
    bench: [
      { file: 'apex_agents_external', column: 'Pass@1 score', name: 'APEX-Agents' },
      { file: 'rli_external', column: 'Score', name: 'Remote Labor Index' },
      { file: 'vending_bench_2_external', column: 'Score', name: 'Vending-Bench 2' },
    ],
  },
  {
    id: 'documents',
    name: 'Documents & PDFs',
    bench: [{ file: 'gdp_pdf_external', column: 'GDP.pdf score', name: 'GDP.pdf' }],
  },
  {
    id: 'reasoning',
    name: 'Reasoning',
    bench: [
      { file: 'arc_agi_2_external', column: 'Score', name: 'ARC-AGI-2' },
      { file: 'simplebench_external', column: 'Score (AVG@5)', name: 'SimpleBench' },
    ],
  },
  {
    id: 'science',
    name: 'Science & research',
    bench: [
      { file: 'critpt_external', column: 'Accuracy', name: 'CritPt' },
      { file: 'scicode_external', column: 'Score', name: 'SciCode' },
      { file: 'hle_external', column: 'Accuracy', name: 'Humanity’s Last Exam' },
    ],
  },
  {
    id: 'math',
    name: 'Math',
    bench: [
      { file: 'frontiermath_tiers_1_3_v2', column: 'Best score (across scorers)', name: 'FrontierMath 1–3' },
      { file: 'frontiermath_tier_4_v2', column: 'Best score (across scorers)', name: 'FrontierMath 4' },
    ],
  },
  {
    id: 'facts',
    name: 'Facts, not made up',
    bench: [{ file: 'simpleqa_verified', column: 'Best score (across scorers)', name: 'SimpleQA Verified' }],
  },
]

const day = 86400_000
/** The chart looks back this far. */
const span = 365 * day
/** Models older than this are not current any more. */
const current = 240 * day
/** Changes from this far back are listed; shutdowns this far ahead. */
const recent = 45 * day
const ahead = 60 * day

const key = (name: string) => name.toLowerCase().replace(/[^a-z0-9]/g, '')
const blended = (p: { in: number; out: number }) => (3 * p.in + p.out) / 4

// ───────── Sources ─────────

type Score = { group: string; date: string; score: number }

async function benchmarks(): Promise<{ meta: Map<string, { group: string; org: string; date: string; access: string }>; scores: Map<string, Score[]> }> {
  const zip = await download('https://epoch.ai/data/benchmark_data.zip')
  const want = new Set(['model_metadata.csv', ...useCaseDefs.flatMap((u) => u.bench.map((b) => `${b.file}.csv`))])
  const files = unzipSync(new Uint8Array(zip), { filter: (f) => want.has(f.name.split('/').pop()!) })
  const text = (name: string) => {
    const hit = Object.keys(files).find((f) => f.split('/').pop() === name)
    return hit ? strFromU8(files[hit]) : ''
  }

  const meta = new Map(
    csv(text('model_metadata.csv'))
      .filter((r) => r.model_group)
      .map((r) => [r.model_version, { group: r.model_group, org: r.organization, date: r.date, access: r.accessibility }]),
  )

  const scores = new Map<string, Score[]>()
  for (const b of useCaseDefs.flatMap((u) => u.bench)) {
    const best = new Map<string, Score>()
    for (const r of csv(text(`${b.file}.csv`))) {
      const m = meta.get(r['Model version'])
      const v = Number(r[b.column])
      if (!m || !r[b.column] || !Number.isFinite(v)) continue
      // A model is often run at several reasoning efforts; it counts with its best.
      const prev = best.get(m.group)
      if (!prev || v > prev.score) best.set(m.group, { group: m.group, date: m.date || r['Release date'], score: Math.max(0, v) })
    }
    scores.set(b.file, [...best.values()])
  }
  return { meta, scores }
}

type Routed = { name: string; price: { in: number; out: number } | null; context: number | null; sunset: string | null; url: string }

async function router(): Promise<Map<string, Routed>> {
  type M = {
    id: string
    name: string
    pricing?: { prompt?: string; completion?: string }
    context_length?: number
    expiration_date?: string | null
  }
  const res = await get('https://openrouter.ai/api/v1/models', 3600)
  const { data } = (await res.json()) as { data: M[] }
  const out = new Map<string, Routed>()
  for (const m of data) {
    if (m.id.includes(':')) continue // batch and free variants
    const prefix = m.id.split('/')[0]
    if (!makerDefs.some((d) => d.router === prefix)) continue
    const name = m.name.replace(/^[^:]+:\s*/, '')
    const inP = Number(m.pricing?.prompt) * 1e6
    const outP = Number(m.pricing?.completion) * 1e6
    const k = key(name)
    if (out.has(k)) continue
    out.set(k, {
      name,
      price: Number.isFinite(inP) && Number.isFinite(outP) && inP + outP > 0 ? { in: round(inP), out: round(outP) } : null,
      context: m.context_length ?? null,
      sunset: m.expiration_date ?? null,
      url: `https://openrouter.ai/${m.id}`,
    })
  }
  return out
}

const round = (n: number) => Math.round(n * 1000) / 1000

// ───────── Putting it together ─────────

export function build(eci: Ranked[], bench: Awaited<ReturnType<typeof benchmarks>> | null, routed: Map<string, Routed> | null, now: number): Models {
  const models: Record<string, Model> = {}
  const add = (name: string, org: string, date: string, open: boolean, eciScore: number | null) => {
    const r = routed?.get(key(name))
    models[name] ??= {
      name,
      lab: makerOf.get(org) ?? null,
      org,
      date,
      eci: eciScore,
      open,
      price: r?.price ?? null,
      context: r?.context ?? null,
      sunset: r?.sunset ?? null,
      url: r?.url ?? null,
    }
    return models[name]
  }
  for (const r of eci) add(r.model, r.org, r.date, r.open, r.score)
  if (bench) for (const m of bench.meta.values()) if (makerOf.has(m.org)) add(m.group, m.org, m.date, /open/i.test(m.access), null)

  const live = (m: Model, at: number) =>
    m.lab !== null && Date.parse(m.date) <= at && at - Date.parse(m.date) < current && !(m.sunset && Date.parse(m.sunset) <= at)

  // Who leads: the best Capabilities Index to date, per lab.
  const byDate = [...eci].sort((a, b) => a.date.localeCompare(b.date))
  const start = now - span
  const history: Line[] = []
  for (const line of [...makerDefs.filter((m) => m.color), openLine]) {
    const mine = byDate.filter((r) => (line.id === 'open' ? r.open : makerOf.get(r.org) === line.id))
    const points: Line['points'] = []
    let best: Ranked | null = null
    for (const r of mine) {
      if (best && r.score <= best.score) continue
      best = r
      if (Date.parse(r.date) < start) continue
      points.push({ date: r.date, eci: r.score, model: r.model })
    }
    const before = mine.filter((r) => Date.parse(r.date) < start).sort((a, b) => b.score - a.score)[0]
    if (before) points.unshift({ date: new Date(start).toISOString().slice(0, 10), eci: before.score, model: before.model })
    if (points.length) history.push({ id: line.id, points })
  }
  const leader = eci[0]?.model ?? null

  // Best model per use case, at a given moment: each benchmark scaled to its best model, then averaged.
  const rank = (u: (typeof useCaseDefs)[number], at: number) => {
    const sum = new Map<string, { total: number; n: number }>()
    for (const b of u.bench) {
      const list = (bench?.scores.get(b.file) ?? []).filter((s) => models[s.group] && live(models[s.group], at))
      const top = Math.max(0, ...list.map((s) => s.score))
      if (!top) continue
      for (const s of list) {
        const e = sum.get(s.group) ?? { total: 0, n: 0 }
        e.total += s.score / top
        e.n++
        sum.set(s.group, e)
      }
    }
    // Measured on at least half of the benchmarks, so one lucky score is not enough.
    const need = Math.ceil(u.bench.length / 2)
    const list = [...sum].filter(([, e]) => e.n >= need).map(([model, e]) => ({ model, score: e.total / e.n }))
    const top = Math.max(0, ...list.map((r) => r.score))
    return list.map((r) => ({ model: r.model, score: top ? r.score / top : 0 })).sort((a, b) => b.score - a.score)
  }

  const useCases: UseCase[] = useCaseDefs.map((u) => {
    const ranking = rank(u, now)
    const value = ranking
      .filter((r) => r.score >= 0.9 && models[r.model].price)
      .sort((a, b) => blended(models[a.model].price!) - blended(models[b.model].price!))[0]
    const open = ranking.find((r) => models[r.model].open)
    const picks = [ranking[0], value, open].filter(Boolean) as { model: string; score: number }[]
    return {
      id: u.id,
      name: u.name,
      benchmarks: u.bench.map((b) => b.name),
      ranking: ranking.slice(0, 8),
      best: ranking[0]?.model ?? null,
      value: value && value.model !== ranking[0]?.model ? value.model : null,
      open: open?.model ?? null,
      scores: Object.fromEntries(picks.map((r) => [r.model, r.score])),
    }
  })

  // Line-ups: per lab, the current models that are not beaten on both strength and price by a sibling.
  const lineups = makerDefs
    .map((m) => {
      const mine = Object.values(models)
        .filter((x) => x.lab === m.id && x.eci !== null && x.price && live(x, now))
        .sort((a, b) => b.eci! - a.eci!)
      const keep: Model[] = []
      for (const x of mine) if (!keep.length || blended(x.price!) < blended(keep.at(-1)!.price!)) keep.push(x)
      return { lab: m.id, models: keep.slice(0, 4).map((x) => x.name) }
    })
    .filter((l) => l.models.length)
    .sort((a, b) => models[b.models[0]].eci! - models[a.models[0]].eci!)

  // Price against strength: a model is on the frontier when nothing is both cheaper and stronger.
  const priced = Object.values(models)
    .filter((x) => x.eci !== null && x.price && blended(x.price) > 0 && live(x, now))
    .sort((a, b) => blended(a.price!) - blended(b.price!) || b.eci! - a.eci!)
  const best: string[] = []
  let top = -Infinity
  for (const x of priced) if (x.eci! > top) best.push(x.name), (top = x.eci!)
  const frontier = { models: priced.map((x) => x.name), best }

  // What changed: a new #1 overall or per use case, a new model in the top 5, shutdowns coming up.
  const news = new Map<string, Move & { kind: 'model' }>()
  const note = (model: string, date: string) => {
    const k = `${date}:${model}`
    if (!news.has(k)) news.set(k, { kind: 'model', date, model, rank: null, tops: [] })
    return news.get(k)!
  }
  const ranked: Ranked[] = []
  for (const r of byDate) {
    const pos = ranked.filter((x) => x.score > r.score).length + 1
    ranked.push(r)
    if (now - Date.parse(r.date) > recent || pos > 5) continue
    const n = note(r.model, r.date)
    n.rank = pos
    if (pos === 1) n.tops.push('Overall')
  }
  for (const u of useCaseDefs) {
    const dates = [...new Set(u.bench.flatMap((b) => (bench?.scores.get(b.file) ?? []).map((s) => s.date)))]
      .filter((d) => d && now - Date.parse(d) <= recent)
      .sort()
    for (const d of dates) {
      const t = Date.parse(d)
      const after = rank(u, t)
      const before = rank(u, t - day)[0]?.model
      const lead = after[0]
      if (!lead || lead.model === before || models[lead.model].date !== d) continue
      // A lead within 1% is a tie, not news.
      const was = after.find((r) => r.model === before)
      if (was && was.score > 0.99) continue
      note(lead.model, d).tops.push(u.name)
    }
  }
  const moves: Move[] = [...news.values()]
  const sunsets = new Map<string, Move & { kind: 'sunset' }>()
  for (const r of routed?.values() ?? []) {
    if (!r.sunset) continue
    const t = Date.parse(r.sunset)
    const lab = makerDefs.find((m) => r.url.includes(`/${m.router}/`))?.id
    if (!lab || t < now - day || t - now > ahead) continue
    const k = `${r.sunset}:${lab}`
    const e = sunsets.get(k) ?? { kind: 'sunset', date: r.sunset, lab, models: [] }
    e.models.push(r.name)
    sunsets.set(k, e)
  }
  moves.push(...sunsets.values())
  // The newest changes first, then the shutdowns coming up, soonest first.
  moves.sort((a, b) => {
    const fa = a.kind === 'sunset'
    const fb = b.kind === 'sunset'
    if (fa !== fb) return fa ? 1 : -1
    return fa ? a.date.localeCompare(b.date) : b.date.localeCompare(a.date)
  })

  // Only the models the page shows travel to the browser.
  const used = new Set<string>()
  for (const l of history) for (const p of l.points) used.add(p.model)
  for (const u of useCases) for (const n of [...u.ranking.map((r) => r.model), ...Object.keys(u.scores)]) used.add(n)
  for (const l of lineups) for (const n of l.models) used.add(n)
  for (const m of moves) if (m.kind === 'model') used.add(m.model)
  if (leader) used.add(leader)
  for (const n of frontier.models) used.add(n)

  return {
    models: Object.fromEntries([...used].filter((n) => models[n]).map((n) => [n, models[n]])),
    leader,
    history,
    useCases,
    lineups,
    moves,
    frontier,
  }
}

const cacheKey = 'pulse:models:v4'

export async function fetchModels(): Promise<Models | null> {
  const cache = getCache()
  const hit = (await cache.get(cacheKey).catch(() => null)) as Models | null
  if (hit) return hit
  const [eci, bench, routed] = await Promise.all([safe('eci', eciRows), safe('benchmarks', benchmarks), safe('openrouter', router)])
  if (!eci?.length) return null
  const out = build(eci, bench, routed, Date.now())
  // Benchmarks move slowly; keep the result a few hours so the 2 MB archive is not fetched on every rebuild.
  if (bench && routed) await cache.set(cacheKey, out, { ttl: 3 * 3600, name: 'pulse-models' }).catch(() => {})
  return out
}
