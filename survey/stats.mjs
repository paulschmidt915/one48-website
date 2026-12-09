#!/usr/bin/env node
// Bucketlist survey: live team view for the field period, in the terminal.
//
//   node survey/stats.mjs                              Firestore (Application Default Credentials)
//   node survey/stats.mjs --write-aggregate            also write survey_aggregate/live (needs >= 20 completed)
//   FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 node survey/stats.mjs
//   node survey/stats.mjs --from-jsonl .survey-dev/responses.jsonl
//
// Read-only on survey_responses. The only write is survey_aggregate/live, and only with --write-aggregate.
// With --from-jsonl that write goes to <out>/aggregate_live.json instead (a preview; no database is touched).

import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import {
  loadDefinition,
  loadSource,
  parseArgs,
  buildColumns,
  activeSeconds,
  median,
  quantile,
  isUsable,
  isInTarget,
  usableContext,
} from './export.mjs'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const MIN_AGGREGATE = 20

const pct = (n, d) => (d ? `${((100 * n) / d).toFixed(1)}%` : '-')
const num = (x, dp = 0) => (Number.isFinite(x) ? x.toFixed(dp) : '-')
const mean = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : NaN)
const r3 = (x) => Math.round(x * 1000) / 1000

function table(title, rows, head) {
  console.log(`\n${title}`)
  const all = [head, ...rows].map((r) => r.map(String))
  const w = head.map((_, i) => Math.max(...all.map((r) => r[i].length)))
  all.forEach((r, k) => {
    console.log('  ' + r.map((c, i) => (i === 0 ? c.padEnd(w[i]) : c.padStart(w[i]))).join('  '))
    if (k === 0) console.log('  ' + w.map((x) => '-'.repeat(x)).join('  '))
  })
}

function groupTable(title, docs, keyOf, usableSet) {
  const g = new Map()
  for (const d of docs) {
    const k = keyOf(d) || '(none)'
    const e = g.get(k) ?? { n: 0, done: 0, usable: 0 }
    e.n++
    if (d.done) e.done++
    if (usableSet.has(d)) e.usable++
    g.set(k, e)
  }
  const rows = [...g.entries()].sort((a, b) => b[1].n - a[1].n).map(([k, e]) => [k, e.n, e.done, pct(e.done, e.n), e.usable])
  table(title, rows, ['', 'started', 'completed', 'rate', 'usable'])
}

/** survey_aggregate/live: n = all started responses (as the dev store counts), completed = finished ones; the means and shares are over completed responses only. */
export function buildAggregate(def, docs) {
  const completed = docs.filter((d) => d.done)
  const grid = (id) => def.SCREENS.find((s) => s.id === id).rows.map((r) => r.key)
  const meanOf = (k) => {
    const v = completed.map((d) => d.answers[k]).filter((x) => typeof x === 'number')
    return v.length ? r3(mean(v)) : null
  }
  const top = completed.map((d) => d.answers.top1).filter((x) => def.TOP_IDS.includes(x))
  return {
    n: docs.length,
    completed: completed.length,
    tension: Object.fromEntries(grid('tension').map((k) => [k, meanOf(k)])),
    top1: Object.fromEntries(def.TOP_IDS.map((t) => [t, top.length ? r3(top.filter((x) => x === t).length / top.length) : null])),
    friction: Object.fromEntries(grid('friction').map((k) => [k, meanOf(k)])),
  }
}

async function main() {
  const args = parseArgs(process.argv.slice(2))
  const def = await loadDefinition()
  const src = await loadSource(args)
  const docs = src.docs
  const now = new Date()
  console.log(`Bucketlist survey, live view (${now.toISOString().replace('T', ' ').slice(0, 19)} UTC)`)
  console.log(`Source: ${src.source}`)

  const completed = docs.filter((d) => d.done)
  const partial = docs.filter((d) => !d.done)
  const ctx = usableContext(def, docs)
  const usableDocs = docs.filter((d) => isUsable(d, ctx))
  const usableSet = new Set(usableDocs)

  table(
    'Overview',
    [
      ['started (consented)', docs.length, ''],
      ['completed', completed.length, pct(completed.length, docs.length)],
      ['partial', partial.length, pct(partial.length, docs.length)],
      ['  of which under 18', docs.filter((d) => d.answers.age_band === 'u18').length, ''],
      ['took the optional block', docs.filter((d) => d.extra).length, pct(docs.filter((d) => d.extra).length, completed.length) + ' of completed'],
      ['usable (rule in README)', usableDocs.length, pct(usableDocs.length, docs.length)],
      ['  of which in target', usableDocs.filter(isInTarget).length, pct(usableDocs.filter(isInTarget).length, usableDocs.length) + ' of usable'],
    ],
    ['', 'n', 'share'],
  )

  groupTable('By channel (src)', docs, (d) => d.src, usableSet)
  groupTable('By price arm', docs, (d) => d.arm, usableSet)
  groupTable('By device', docs, (d) => d.dev, usableSet)
  groupTable('By language', docs, (d) => d.lang, usableSet)

  const act = completed.map(activeSeconds).filter((x) => Number.isFinite(x))
  console.log('\nTime of completers (active seconds, summed over screens)')
  console.log(`  n=${act.length}  median ${num(median(act), 0)} s  90th percentile ${num(quantile(act, 0.9), 0)} s  (budget: median under 180 s)`)
  console.log(`  speed cut-off for "usable": one third of the median = ${num(ctx.medianActive / 3, 0)} s`)

  // drop-off: how many reached each screen
  const { cols } = buildColumns(def)
  const flow = [...def.SCREENS, ...def.EXTRA_SCREENS].map((s) => s.id)
  const idx = new Map(flow.map((id, i) => [id, i]))
  const keysOf = new Map()
  for (const c of cols) if (['single', 'multi', 'scale', 'text_len'].includes(c.type) && idx.has(c.screen)) {
    const k = c.type === 'text_len' ? c.variable.replace(/_chars$/, '') : c.variable
    keysOf.set(k, c.screen)
  }
  const reached = (d) => {
    let r = idx.get(d.screen) ?? 0
    for (const k of Object.keys(d.answers)) r = Math.max(r, idx.get(keysOf.get(k)) ?? 0)
    if (d.done) r = Math.max(r, idx.get('thanks'))
    return r
  }
  const rs = docs.map(reached)
  const thanksIdx = idx.get('thanks')
  const rows = []
  let prev = null
  flow.forEach((id, i) => {
    const isExtra = i > thanksIdx
    const n = rs.filter((r) => r >= i).length
    const base = isExtra ? docs.filter((d) => d.extra).length || null : docs.length
    const lost = prev === null || isExtra ? '' : prev - n
    rows.push([(isExtra ? '+ ' : '') + id, n, base ? pct(n, base) : '-', lost === '' ? '' : lost > 0 ? `-${lost}` : '0'])
    if (!isExtra) prev = n
  })
  table('Drop-off: respondents who reached each screen (optional block: share of those who took it)', rows, ['screen', 'reached', 'share', 'lost'])

  const agg = buildAggregate(def, docs)
  console.log('\nLive aggregate (completed only)')
  if (agg.completed < MIN_AGGREGATE) {
    console.log(`  ${agg.completed} completed: below ${MIN_AGGREGATE}, nothing would be published.`)
  } else {
    console.log('  tension means (1-5): ' + Object.entries(agg.tension).map(([k, v]) => `${k} ${v}`).join('  '))
    console.log('  top1 shares:         ' + Object.entries(agg.top1).map(([k, v]) => `${k} ${v}`).join('  '))
    console.log('  friction means (1-5): ' + Object.entries(agg.friction).map(([k, v]) => `${k} ${v}`).join('  '))
  }

  if (args['write-aggregate']) {
    if (agg.completed < MIN_AGGREGATE) {
      console.log(`\n--write-aggregate: skipped (needs at least ${MIN_AGGREGATE} completed, have ${agg.completed}).`)
    } else if (src.db) {
      const { FieldValue } = await import('firebase-admin/firestore')
      await src.db.doc('survey_aggregate/live').set({ ...agg, updatedAt: FieldValue.serverTimestamp() })
      console.log(`\n--write-aggregate: survey_aggregate/live written (${src.source}).`)
    } else {
      const out = path.resolve(String(args.out || path.join(HERE, 'out')))
      fs.mkdirSync(out, { recursive: true })
      const file = path.join(out, 'aggregate_live.json')
      fs.writeFileSync(file, JSON.stringify({ ...agg, updatedAt: now.toISOString() }, null, 2) + '\n')
      console.log(`\n--write-aggregate: source is a JSONL file, so no database was written. Preview: ${file}`)
    }
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((e) => {
    console.error(e?.stack || e)
    process.exit(1)
  })
}
