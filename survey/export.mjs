#!/usr/bin/env node
// Bucketlist survey: export the responses to flat files for the analysis.
//
//   node survey/export.mjs                          read Firestore (Application Default Credentials)
//   FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 node survey/export.mjs
//   node survey/export.mjs --from-jsonl .survey-dev/responses.jsonl
//
// Options
//   --out <dir>              output folder (default survey/out)
//   --with-emails            also write waitlist_emails.csv (default: only a count, never e-mail addresses)
//   --waitlist-jsonl <file>  waitlist lines of the dev store (default: waitlist.jsonl next to the responses file)
//   --codebook-only          write only codebook.csv (needs no data; fake_data.py uses it)
//   --project <id>           Firebase project (default env SURVEY_FIREBASE_PROJECT, else one48-4b962)
//
// Every column is derived from src/lib/survey/definition.ts: change a question there and the export follows.
// This file also exports the helpers that stats.mjs uses (loadSource, buildColumns, isUsable, ...).

import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const REPO = path.resolve(HERE, '..')
export const DEFAULT_PROJECT = 'one48-4b962'

// ---- definition.ts, loaded through Node's native TypeScript stripping ---------------------------------------

export async function loadDefinition() {
  // Node warns that the package has no "type": "module"; the warning is noise here.
  process.removeAllListeners('warning')
  return import(pathToFileURL(path.join(REPO, 'src/lib/survey/definition.ts')).href)
}

// ---- Small helpers ---------------------------------------------------------------------------------------------

export function parseArgs(argv) {
  const out = { _: [] }
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (a.startsWith('--')) {
      const key = a.slice(2)
      const next = argv[i + 1]
      if (next !== undefined && !next.startsWith('--')) {
        out[key] = next
        i++
      } else out[key] = true
    } else out._.push(a)
  }
  return out
}

/** Timestamps arrive as Firestore Timestamps, ISO strings, epoch numbers or {seconds, nanoseconds}. Returns ms or null. */
export function toMs(v) {
  if (v === null || v === undefined || v === '') return null
  if (typeof v === 'number') return Number.isFinite(v) ? (v < 1e11 ? v * 1000 : v) : null
  if (typeof v === 'string') {
    const t = Date.parse(v)
    return Number.isNaN(t) ? null : t
  }
  if (v instanceof Date) return v.getTime()
  if (typeof v === 'object') {
    if (typeof v.toMillis === 'function') return v.toMillis()
    if (typeof v.toDate === 'function') return v.toDate().getTime()
    const s = v.seconds ?? v._seconds
    if (s !== undefined) return Number(s) * 1000 + Math.floor(Number(v.nanoseconds ?? v._nanoseconds ?? 0) / 1e6)
    if (v.$date !== undefined) return toMs(v.$date)
    if (v.__ts !== undefined) return toMs(v.__ts)
  }
  return null
}

const isObj = (x) => x !== null && typeof x === 'object' && !Array.isArray(x)

/** One stored document → the fields the tools need, timestamps in ms. */
export function normalize(raw, fallbackId) {
  return {
    token: String(raw.token ?? fallbackId ?? ''),
    v: raw.v ?? null,
    lang: raw.lang ?? '',
    src: raw.src ?? '',
    dev: raw.dev ?? '',
    arm: raw.arm === undefined || raw.arm === null ? '' : String(raw.arm),
    createdAt: toMs(raw.createdAt),
    consentAt: toMs(raw.consentAt),
    updatedAt: toMs(raw.updatedAt),
    doneAt: toMs(raw.doneAt),
    screen: raw.screen ?? '',
    done: raw.done === true,
    extra: raw.extra === true,
    answers: isObj(raw.answers) ? raw.answers : {},
    ms: isObj(raw.ms) ? raw.ms : {},
    order: isObj(raw.order) ? raw.order : {},
  }
}

// ---- Sources -----------------------------------------------------------------------------------------------------

/**
 * Dev store (`.survey-dev/responses.jsonl`, written by src/lib/survey/server/store.ts): an event log, one JSON line per
 * write: `{at, op: 'create', token, doc}` and `{at, op: 'update', token, patch}`. It is replayed in file order exactly
 * as the store does: create sets the document, update replaces `screen`, sets `updatedAt` = `at`, merges `answers`,
 * `ms` and `order` key by key, sets `done` and `doneAt` = `at` when `patch.done`, and sets `extra` when present.
 * An update for an unknown token is ignored (the API answers 404 there). The store removes the lines of a deleted
 * response from the file itself. Fallback for other shapes: a line without `op` but with `token` is a full or partial
 * document state, merged key by key (last line per token wins); `deleted: true` removes the token.
 */
export function readJsonl(file) {
  const text = fs.readFileSync(file, 'utf8')
  const byToken = new Map()
  let bad = 0
  for (const line of text.split('\n')) {
    if (!line.trim()) continue
    let j
    try {
      j = JSON.parse(line)
    } catch {
      bad++
      continue
    }
    const token = j.token ?? j.id ?? j._id
    if (!token) {
      bad++
      continue
    }
    if (j.deleted === true || j._deleted === true || j.op === 'delete') {
      byToken.delete(token)
      continue
    }
    if (j.op === 'create' && isObj(j.doc)) {
      byToken.set(token, { ...j.doc })
      continue
    }
    if (j.op === 'update' && isObj(j.patch)) {
      const d = byToken.get(token)
      if (!d) continue
      const p = j.patch
      d.screen = p.screen ?? d.screen
      d.updatedAt = j.at
      for (const k of ['answers', 'ms', 'order']) if (isObj(p[k])) d[k] = { ...(d[k] ?? {}), ...p[k] }
      if (p.done) {
        d.done = true
        d.doneAt = j.at
      }
      if (p.extra !== undefined) d.extra = p.extra
      continue
    }
    const prev = byToken.get(token) ?? {}
    const next = { ...prev, ...j }
    for (const k of ['answers', 'ms', 'order']) {
      if (isObj(prev[k]) || isObj(j[k])) next[k] = { ...(prev[k] ?? {}), ...(j[k] ?? {}) }
    }
    byToken.set(token, next)
  }
  if (bad) console.warn(`warning: ${bad} unreadable line(s) in ${file} skipped`)
  return [...byToken.entries()].map(([token, raw]) => normalize(raw, token))
}

async function openFirestore(project) {
  const { initializeApp, getApps } = await import('firebase-admin/app')
  const { getFirestore } = await import('firebase-admin/firestore')
  const app = getApps()[0] ?? initializeApp({ projectId: project })
  return getFirestore(app)
}

/**
 * Where the data comes from. Returns { docs, source, waitlist(): Promise<{count, rows?}> }.
 * Priority: --from-jsonl, then FIRESTORE_EMULATOR_HOST, then production through Application Default Credentials.
 */
export async function loadSource(args, { withEmails = false } = {}) {
  const project = args.project || process.env.SURVEY_FIREBASE_PROJECT || DEFAULT_PROJECT
  if (args['from-jsonl']) {
    const file = path.resolve(String(args['from-jsonl']))
    const docs = readJsonl(file)
    const wl = args['waitlist-jsonl'] ? path.resolve(String(args['waitlist-jsonl'])) : path.join(path.dirname(file), 'waitlist.jsonl')
    return {
      docs,
      source: `JSONL ${file}`,
      waitlist: async () => {
        if (!fs.existsSync(wl)) return { count: null, rows: [], note: `no waitlist file (${wl})` }
        const rows = fs
          .readFileSync(wl, 'utf8')
          .split('\n')
          .filter((l) => l.trim())
          .map((l) => {
            try {
              return JSON.parse(l)
            } catch {
              return null
            }
          })
          .filter(Boolean)
        const seen = new Map()
        for (const r of rows) if (r.email) seen.set(String(r.email).toLowerCase(), r)
        const uniq = [...seen.values()]
        return { count: uniq.length, rows: withEmails ? uniq : [] }
      },
    }
  }
  const emulator = process.env.FIRESTORE_EMULATOR_HOST
  const db = await openFirestore(project)
  const label = emulator ? `Firestore emulator ${emulator} (project ${project})` : `Firestore PRODUCTION project ${project} (read only)`
  const snap = await db.collection('survey_responses').get()
  const docs = snap.docs.map((d) => normalize({ ...d.data(), token: d.id }, d.id))
  return {
    docs,
    source: label,
    waitlist: async () => {
      const col = db.collection('survey_waitlist')
      if (!withEmails) {
        const c = await col.count().get()
        return { count: c.data().count, rows: [] }
      }
      const s = await col.select('email', 'lang', 'src').get()
      return { count: s.size, rows: s.docs.map((d) => d.data()) }
    },
    db,
  }
}

// ---- Columns, derived from definition.ts -----------------------------------------------------------------------

// Which pre-registered assumption or pass mark a variable feeds (see README, "Definitions").
const TESTS = {
  age_band: 'Pass mark 3: in_target (age 20-35); filter: under-18 excluded',
  city: 'Context; comparison (d) Vienna vs elsewhere',
  status: 'Usable-respondent check; context',
  out_freq: 'Pass mark 3: in_target (goes out 3+ times a month)',
  save: 'Pass mark 3: in_target (saves places in at least one way); problem exists today',
  last_decision: 'Current behaviour: does the saved place get used (context for the tension)',
  saved_n: 'Pass mark 2: saved places; comparison (a) heavy vs light savers',
  visited_share: 'Pass mark 2: share of saved places not visited (target >= 50%)',
  t_a: 'Insight Score C1 (tension strength) if top1 = a; tension validation',
  t_b: 'Insight Score C1 if top1 = b; tension validation',
  t_c: 'Insight Score C1 if top1 = c; tension validation',
  t_d: 'Insight Score C1 if top1 = d; tension validation (draft statement)',
  top1: 'Insight Score C1 (which tension) and C3 (agreement on the top tension)',
  f_top: 'Insight Score C2 (frequency of the top tension)',
  main_tool: 'Context for solve_main (which current solution)',
  solve_main: 'Insight Score C4 (100 - score: a weak current solution means an unresolved tension)',
  pay_open: 'Insight Score C5 (openness to pay)',
  fr_find: 'Friction journey stage 1 (where it hurts)',
  fr_save: 'Friction journey stage 2',
  fr_decide: 'Friction journey stage 3',
  fr_go: 'Friction journey stage 4',
  fr_after: 'Friction journey stage 5',
  c_weekly: 'Concept test: weekly use intention (stated)',
  stop: 'Concept test: barriers',
  keep_plus: 'Pass mark 4: would keep Plus at the arm price (299 arm >= 15% yes); price experiment',
  beta_click: 'Pass mark 5: beta tap (observed behaviour, >= 15% of completers)',
}

const NOTES = {
  main_tool: 'Only asked when two or more tools were ticked in save; one ticked tool is stored automatically, none stays none.',
  e_nopay: 'Only shown when pay_open = 1.',
}

const scaleText = (sc) =>
  sc.labels.map((x, i) => `${i + 1}=${x.en}`).join('; ') + ` (ends: ${sc.ends[0].en} / ${sc.ends[1].en})`

export function buildColumns(def) {
  const cols = []
  const add = (c) =>
    cols.push({ screen: '(meta)', question: '', type: '', allowed: '', labels: '', scale: '', tests: '', note: '', ...c })
  let order = 0
  const meta = [
    ['id', 'Anonymous sequential number in order of createdAt (re-assigned at every export; NOT the token)', 'meta'],
    ['v', 'Survey version at the time of the response', 'meta'],
    ['lang', 'Language at start (en/de)', 'meta'],
    ['src', 'Channel tag from the ?s= link ("" if none)', 'meta'],
    ['dev', 'Device class (ios/android/desktop/other)', 'meta'],
    ['arm', 'Price arm drawn at start (cents: 199/299/499)', 'meta'],
    ['created', 'Day the response was started (Europe/Vienna, day only)', 'meta'],
    ['consent', '1 if the consent timestamp is present', 'meta'],
    ['done', '1 if the thanks screen was reached', 'meta'],
    ['extra', '1 if the optional block was taken', 'meta'],
    ['last_screen', 'Id of the last screen reached', 'meta'],
    ['active_seconds', 'Sum of milliseconds over all screens / 1000', 'meta'],
    ['wall_seconds', 'updatedAt - createdAt in seconds (includes pauses)', 'meta'],
  ]
  for (const [variable, question, type] of meta) add({ variable, question, type, order: order++ })
  const allowedOf = (opts) => ({ allowed: opts.map((x) => x.id).join('|'), labels: opts.map((x) => x.label.en).join('|') })

  const textKeys = []
  const screens = [...def.SCREENS, ...def.EXTRA_SCREENS]
  for (const s of screens) {
    const base = { screen: s.id, order: order++ }
    const opt = s.optional ? 'Optional (may be skipped). ' : ''
    switch (s.kind) {
      case 'single':
        add({ ...base, variable: s.key, type: 'single', question: s.q.en, ...allowedOf(s.options), tests: TESTS[s.key] ?? 'Context (unscored)', note: opt + (NOTES[s.key] ?? '') })
        break
      case 'multi':
        add({ ...base, variable: s.key, type: 'multi', question: s.q.en, ...allowedOf(s.options), tests: TESTS[s.key] ?? 'Context (unscored)', note: 'Stored as a|b|c; one 0/1 column per option follows. ' + (NOTES[s.key] ?? '') })
        for (const x of s.options) {
          add({ ...base, variable: `${s.key}__${x.id}`, type: 'dummy', question: `${s.q.en} [${x.label.en}]`, allowed: '0|1', labels: 'no|yes', tests: TESTS[s.key] ?? 'Context (unscored)' })
        }
        break
      case 'scale':
        add({ ...base, variable: s.key, type: 'scale', question: s.q.en, allowed: '1|2|3|4|5', scale: scaleText(s.scale), tests: TESTS[s.key] ?? 'Context (unscored)', note: opt + (NOTES[s.key] ?? '') })
        break
      case 'grid':
        for (const r of s.rows) {
          add({ ...base, variable: r.key, type: 'scale', question: `${s.q.en} ${r.text.en}`, allowed: '1|2|3|4|5', scale: scaleText(s.scale), tests: TESTS[r.key] ?? 'Context (unscored)' })
        }
        break
      case 'pair':
        for (const p of s.parts) {
          add({ ...base, variable: p.key, type: 'single', question: `${s.q.en}: ${p.q.en}`, ...allowedOf(p.options), tests: TESTS[p.key] ?? 'Context (unscored)', note: 'Skippable.' })
        }
        break
      case 'freqTop':
        add({ ...base, variable: s.key, type: 'scale', question: `${s.q.en} (about the situation chosen in top1)`, allowed: '1|2|3|4|5', scale: scaleText(def.FREQUENCY), tests: TESTS[s.key] ?? '' })
        break
      case 'solve':
        add({ ...base, variable: s.keys.tool, type: 'single', question: s.qTool.en, ...allowedOf(def.SAVE_OPTIONS), tests: TESTS[s.keys.tool] ?? '', note: NOTES[s.keys.tool] ?? '' })
        add({ ...base, variable: s.keys.rating, type: 'scale', question: s.qRating.en, allowed: '1|2|3|4|5', scale: scaleText(s.scale), tests: TESTS[s.keys.rating] ?? '' })
        break
      case 'price':
        add({ ...base, variable: s.key, type: 'single', question: `${s.intro.en} ${s.q.en}`, ...allowedOf(s.options), tests: TESTS[s.key] ?? '', note: '{price} = the respondent arm (199/299/499 cents).' })
        break
      case 'beta':
        add({ ...base, variable: s.key, type: 'single', question: s.q.en, allowed: 'yes|no', labels: `${s.yes.en}|${s.no.en}`, tests: TESTS[s.key] ?? '' })
        break
      case 'text':
        textKeys.push({ key: s.key, screen: s.id, q: s.q.en })
        add({ ...base, variable: `${s.key}_chars`, type: 'text_len', question: `Length in characters of the open answer: ${s.q.en} (the text itself is only in open_answers.csv)`, tests: 'Open answer (coded by hand, see survey/open-answers-coding.md)', note: opt + (NOTES[s.key] ?? '') })
        break
      default:
        order-- // welcome, concept, thanks: no data
    }
  }
  for (const id of def.SCREEN_IDS) {
    add({ screen: id, variable: `ms_${id}`, type: 'ms', question: `Milliseconds on screen ${id}, summed over visits`, order: 1000 })
  }
  return { cols, textKeys }
}

// ---- Value helpers ----------------------------------------------------------------------------------------------

const VIENNA_DAY = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Vienna', year: 'numeric', month: '2-digit', day: '2-digit' })
export const dayOf = (ms) => (ms === null ? '' : VIENNA_DAY.format(new Date(ms)))

export function activeSeconds(doc) {
  let sum = 0
  for (const v of Object.values(doc.ms)) if (typeof v === 'number' && Number.isFinite(v)) sum += v
  return sum / 1000
}
export const wallSeconds = (doc) => (doc.createdAt !== null && doc.updatedAt !== null ? Math.max(0, (doc.updatedAt - doc.createdAt) / 1000) : null)

const asList = (v) => (Array.isArray(v) ? v.map(String) : v === undefined || v === null || v === '' ? null : [String(v)])

export function csvCell(v) {
  if (v === null || v === undefined) return ''
  const s = typeof v === 'number' ? (Number.isInteger(v) ? String(v) : String(Math.round(v * 1000) / 1000)) : String(v)
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}
export const csvLine = (cells) => cells.map(csvCell).join(',') + '\n'

/** Docs sorted by createdAt (stable), each with its sequential anonymous id. */
export function withIds(docs) {
  const sorted = docs
    .map((d, i) => ({ d, i }))
    .sort((a, b) => (a.d.createdAt ?? Infinity) - (b.d.createdAt ?? Infinity) || a.i - b.i)
    .map((x) => x.d)
  return sorted.map((d, i) => ({ ...d, id: i + 1 }))
}

export function wideRow(doc, cols, textKeys) {
  const a = doc.answers
  const textLen = Object.fromEntries(textKeys.map((t) => [`${t.key}_chars`, typeof a[t.key] === 'string' ? a[t.key].trim().length || '' : '']))
  const row = {
    id: doc.id,
    v: doc.v ?? '',
    lang: doc.lang,
    src: doc.src,
    dev: doc.dev,
    arm: doc.arm,
    created: dayOf(doc.createdAt),
    consent: doc.consentAt !== null ? 1 : 0,
    done: doc.done ? 1 : 0,
    extra: doc.extra ? 1 : 0,
    last_screen: doc.screen,
    active_seconds: Math.round(activeSeconds(doc) * 1000) / 1000,
    wall_seconds: wallSeconds(doc) ?? '',
    ...textLen,
  }
  for (const c of cols) {
    if (c.type === 'single' || c.type === 'scale') {
      const v = a[c.variable]
      row[c.variable] = v === undefined || v === null ? '' : v
    } else if (c.type === 'multi') {
      const l = asList(a[c.variable])
      const allowed = c.allowed.split('|')
      row[c.variable] = l ? [...l].sort((x, y) => allowed.indexOf(x) - allowed.indexOf(y)).join('|') : ''
    } else if (c.type === 'dummy') {
      const [key, opt] = c.variable.split('__')
      const l = asList(a[key])
      row[c.variable] = l ? (l.includes(opt) ? 1 : 0) : ''
    } else if (c.type === 'ms') {
      const v = doc.ms[c.variable.slice(3)]
      row[c.variable] = typeof v === 'number' ? v : ''
    }
  }
  return row
}

// ---- The usable-respondent rule (same as survey/analyze.py: keep in step) -------------------------------------------

export const REQUIRED = ['age_band', 'city', 'status', 'out_freq', 'save', 't_a', 't_b', 't_c', 't_d', 'top1', 'f_top', 'solve_main', 'pay_open']
const has = (a, k) => a[k] !== undefined && a[k] !== null && a[k] !== '' && !(Array.isArray(a[k]) && a[k].length === 0)
const constant = (vals) => vals.every((v) => v === vals[0])

export function median(xs) {
  if (!xs.length) return NaN
  const s = [...xs].sort((a, b) => a - b)
  const m = s.length >> 1
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2
}
export function quantile(xs, q) {
  if (!xs.length) return NaN
  const s = [...xs].sort((a, b) => a - b)
  const p = (s.length - 1) * q
  const lo = Math.floor(p)
  const hi = Math.ceil(p)
  return s[lo] + (s[hi] - s[lo]) * (p - lo)
}

export function medianActiveOfCompleters(docs) {
  return median(docs.filter((d) => d.done).map(activeSeconds))
}

export function straightLines(a, tKeys, frKeys) {
  const t = tKeys.map((k) => a[k])
  const f = frKeys.map((k) => a[k])
  if (t.some((v) => v === undefined) || f.some((v) => v === undefined)) return false
  return constant(t) && constant(f)
}

export function isUsable(doc, ctx) {
  const a = doc.answers
  if (!doc.done || doc.consentAt === null) return false
  if (!REQUIRED.every((k) => has(a, k))) return false
  if (a.age_band === 'u18') return false
  if (straightLines(a, ctx.tKeys, ctx.frKeys)) return false
  return activeSeconds(doc) >= ctx.medianActive / 3
}

export function isInTarget(doc) {
  const a = doc.answers
  const save = asList(a.save) ?? []
  return ['20_24', '25_29', '30_35'].includes(a.age_band) && ['3_4', '5_8', '9p'].includes(a.out_freq) && save.some((x) => x !== 'none')
}

export function usableContext(def, docs) {
  const grid = (id) => def.SCREENS.find((s) => s.id === id).rows.map((r) => r.key)
  return { tKeys: grid('tension'), frKeys: grid('friction'), medianActive: medianActiveOfCompleters(docs) }
}

// ---- Main -----------------------------------------------------------------------------------------------------------

async function main() {
  const args = parseArgs(process.argv.slice(2))
  const def = await loadDefinition()
  const outDir = path.resolve(String(args.out || path.join(HERE, 'out')))
  fs.mkdirSync(outDir, { recursive: true })
  const { cols, textKeys } = buildColumns(def)

  // codebook.csv
  const cbHead = ['variable', 'screen', 'screen_order', 'question_en', 'type', 'allowed_values', 'allowed_labels_en', 'scale', 'tests_assumption', 'note']
  const cb = [csvLine(cbHead)]
  for (const c of cols) cb.push(csvLine([c.variable, c.screen, c.order ?? '', c.question, c.type, c.allowed, c.labels, c.scale, c.tests, c.note]))
  fs.writeFileSync(path.join(outDir, 'codebook.csv'), cb.join(''))
  if (args['codebook-only']) {
    console.log(`codebook.csv written (${cols.length} variables) to ${outDir}`)
    return
  }

  const withEmails = args['with-emails'] === true
  const src = await loadSource(args, { withEmails })
  const docs = withIds(src.docs)
  const header = cols.map((c) => c.variable)

  // wide
  const wide = [csvLine(header)]
  for (const d of docs) {
    const row = wideRow(d, cols, textKeys)
    wide.push(csvLine(header.map((h) => row[h] ?? '')))
  }
  fs.writeFileSync(path.join(outDir, 'responses_wide.csv'), wide.join(''))

  // long (all answers except open text; a list answer gives one row per ticked option)
  const longRows = [csvLine(['id', 'key', 'value'])]
  const answerKeys = cols.filter((c) => ['single', 'scale', 'multi'].includes(c.type)).map((c) => c.variable)
  for (const d of docs) {
    for (const k of answerKeys) {
      const v = d.answers[k]
      if (v === undefined || v === null || v === '') continue
      if (Array.isArray(v)) for (const x of v) longRows.push(csvLine([d.id, k, x]))
      else longRows.push(csvLine([d.id, k, v]))
    }
  }
  fs.writeFileSync(path.join(outDir, 'responses_long.csv'), longRows.join(''))

  // open answers (a leading = + - @ gets a quote in front so spreadsheets do not run it as a formula)
  const open = [csvLine(['id', 'key', 'lang', 'text', 'code'])]
  let nOpen = 0
  for (const d of docs) {
    for (const t of textKeys) {
      const raw = d.answers[t.key]
      if (typeof raw !== 'string' || !raw.trim()) continue
      const text = raw.trim()
      open.push(csvLine([d.id, t.key, d.lang, /^[=+\-@\t\r]/.test(text) ? `'${text}` : text, '']))
      nOpen++
    }
  }
  fs.writeFileSync(path.join(outDir, 'open_answers.csv'), open.join(''))

  // waitlist: the count only, unless --with-emails
  const wl = await src.waitlist()
  fs.writeFileSync(path.join(outDir, 'waitlist_count.txt'), wl.count === null ? 'unknown\n' : `${wl.count}\n`)
  if (withEmails) {
    const lines = [csvLine(['email', 'lang', 'src'])]
    for (const r of wl.rows) lines.push(csvLine([r.email, r.lang ?? '', r.src ?? '']))
    fs.writeFileSync(path.join(outDir, 'waitlist_emails.csv'), lines.join(''))
  }

  // summary
  const completed = docs.filter((d) => d.done)
  const ctx = usableContext(def, docs)
  const usable = docs.filter((d) => isUsable(d, ctx))
  const count = (f) => {
    const m = {}
    for (const d of docs) m[f(d) || '(none)'] = (m[f(d) || '(none)'] ?? 0) + 1
    return Object.entries(m).map(([k, v]) => `${k}: ${v}`).join(', ')
  }
  console.log(`Source: ${src.source}`)
  console.log(`Responses: ${docs.length}  completed: ${completed.length}  took the optional block: ${docs.filter((d) => d.extra).length}  open answers: ${nOpen}`)
  console.log(`Usable (rule in README): ${usable.length}  in target: ${usable.filter(isInTarget).length}`)
  console.log(`By price arm: ${count((d) => d.arm)}`)
  console.log(`By channel: ${count((d) => d.src)}`)
  console.log(`Waitlist: ${wl.count === null ? `unknown (${wl.note})` : wl.count}${withEmails ? ' (e-mail addresses written to waitlist_emails.csv: keep that file private)' : ' (count only)'}`)
  console.log(`Written to ${outDir}: responses_wide.csv (${header.length} columns), responses_long.csv, open_answers.csv, waitlist_count.txt, codebook.csv`)
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((e) => {
    console.error(e?.stack || e)
    process.exit(1)
  })
}
