// Storage for the survey. Three implementations behind one small interface:
//   SURVEY_FIRESTORE_EMULATOR=host:port  → Firestore emulator
//   SURVEY_FIREBASE_DATABASE=<id>       (optional) named Firestore database instead of (default)
//   SURVEY_FIREBASE_PROJECT=<id>         → Firestore (firebase/firestore/lite, project id only, no credentials:
//                                          the browser-style access is limited by survey/firestore.rules)
//   neither, outside production          → in-memory store that also appends to .survey-dev/*.jsonl
// In production without configuration getStore() returns null and the routes answer 503.

import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { getApp, getApps, initializeApp } from 'firebase/app'
import {
  addDoc,
  collection,
  connectFirestoreEmulator,
  deleteDoc,
  doc,
  getDoc,
  getFirestore,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore/lite'
import type { DocumentData, Firestore, UpdateData } from 'firebase/firestore/lite'
import { SURVEY_VERSION } from '../definition'
import type { Lang, PriceArm } from '../definition'
import type { AnswerValue, Dev } from './validate'

export type NewResponse = { lang: Lang; src: string; dev: Dev; arm: PriceArm }
export type ResponsePatch = {
  screen: string
  answers: Record<string, AnswerValue>
  ms: Record<string, number>
  order: Record<string, string[]>
  done: boolean
  extra?: boolean
}
export type WaitlistRow = { email: string; lang: Lang; src: string }
export type Aggregate = Record<string, unknown>

export interface SurveyStore {
  createResponse(token: string, data: NewResponse): Promise<void>
  /** false when the document does not exist. */
  updateResponse(token: string, patch: ResponsePatch): Promise<boolean>
  deleteResponse(token: string): Promise<void>
  addWaitlist(row: WaitlistRow): Promise<void>
  readAggregate(): Promise<Aggregate | null>
}

// ---- Firestore (lite) -----------------------------------------------------------------------------

const RESPONSES = 'survey_responses'
const WAITLIST = 'survey_waitlist'

/** Turns timestamps into ISO strings so the result is plain JSON. */
function plain(v: unknown): unknown {
  if (v && typeof v === 'object') {
    if (typeof (v as { toDate?: unknown }).toDate === 'function') return (v as { toDate: () => Date }).toDate().toISOString()
    if (Array.isArray(v)) return v.map(plain)
    return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, plain(x)]))
  }
  return v
}

function firestoreStore(db: Firestore): SurveyStore {
  return {
    async createResponse(token, d) {
      await setDoc(doc(db, RESPONSES, token), {
        v: SURVEY_VERSION,
        lang: d.lang,
        src: d.src,
        dev: d.dev,
        arm: d.arm,
        createdAt: serverTimestamp(),
        consentAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        screen: 'welcome',
        done: false,
        extra: false,
        answers: {},
        ms: {},
        order: {},
      })
    },

    async updateResponse(token, p) {
      // Dotted paths merge into the maps, so concurrent calls do not overwrite each other.
      const fields: Record<string, unknown> = { screen: p.screen, updatedAt: serverTimestamp() }
      for (const [k, v] of Object.entries(p.answers)) fields[`answers.${k}`] = v
      for (const [k, v] of Object.entries(p.ms)) fields[`ms.${k}`] = v
      for (const [k, v] of Object.entries(p.order)) fields[`order.${k}`] = v
      if (p.done) {
        fields.done = true
        fields.doneAt = serverTimestamp()
      }
      if (p.extra !== undefined) fields.extra = p.extra
      try {
        await updateDoc(doc(db, RESPONSES, token), fields as UpdateData<DocumentData>)
        return true
      } catch (e) {
        // A missing document is "not-found"; the rules only allow updates of existing documents, so for a
        // missing one they answer "permission-denied". Both mean: unknown token.
        const code = (e as { code?: string }).code
        if (code === 'not-found' || code === 'permission-denied') return false
        throw e
      }
    },

    async deleteResponse(token) {
      await deleteDoc(doc(db, RESPONSES, token))
    },

    async addWaitlist(row) {
      await addDoc(collection(db, WAITLIST), { email: row.email, lang: row.lang, src: row.src, createdAt: serverTimestamp() })
    },

    async readAggregate() {
      const snap = await getDoc(doc(db, 'survey_aggregate', 'live'))
      return snap.exists() ? (plain(snap.data()) as Aggregate) : null
    },
  }
}

function firestoreDb(projectId: string, emulator?: string): Firestore {
  const app = getApps().some((a) => a.name === 'survey') ? getApp('survey') : initializeApp({ projectId }, 'survey')
  const database = emulator ? undefined : process.env.SURVEY_FIREBASE_DATABASE
  const db = database ? getFirestore(app, database) : getFirestore(app)
  if (emulator) {
    const [host, port] = emulator.split(':')
    connectFirestoreEmulator(db, host || '127.0.0.1', Number(port) || 8080)
  }
  return db
}

// ---- In-memory dev store --------------------------------------------------------------------------

type DevDoc = {
  v: number
  lang: Lang
  src: string
  dev: Dev
  arm: PriceArm
  createdAt: string
  consentAt: string
  updatedAt: string
  screen: string
  done: boolean
  doneAt?: string
  extra: boolean
  answers: Record<string, AnswerValue>
  ms: Record<string, number>
  order: Record<string, string[]>
}

const DEV_DIR = () => path.join(process.cwd(), '.survey-dev')
const RESPONSES_FILE = () => path.join(DEV_DIR(), 'responses.jsonl')
const WAITLIST_FILE = () => path.join(DEV_DIR(), 'waitlist.jsonl')

const mean = (xs: number[]) => (xs.length ? Math.round((xs.reduce((a, b) => a + b, 0) / xs.length) * 1000) / 1000 : null)

function devStore(): SurveyStore {
  const docs = new Map<string, DevDoc>()
  const append = (file: string, line: object) => {
    mkdirSync(DEV_DIR(), { recursive: true })
    appendFileSync(file, JSON.stringify(line) + '\n')
  }

  const applyCreate = (token: string, d: DevDoc) => void docs.set(token, d)
  const applyUpdate = (token: string, p: ResponsePatch, at: string) => {
    const d = docs.get(token)
    if (!d) return false
    d.screen = p.screen
    d.updatedAt = at
    Object.assign(d.answers, p.answers)
    Object.assign(d.ms, p.ms)
    Object.assign(d.order, p.order)
    if (p.done) {
      d.done = true
      d.doneAt = at
    }
    if (p.extra !== undefined) d.extra = p.extra
    return true
  }

  // Pick up where the last dev run stopped (deleted responses are removed from the file, see deleteResponse).
  if (existsSync(RESPONSES_FILE())) {
    for (const line of readFileSync(RESPONSES_FILE(), 'utf8').split('\n')) {
      if (!line) continue
      try {
        const r = JSON.parse(line) as { at: string; op: string; token: string; doc?: DevDoc; patch?: ResponsePatch }
        if (r.op === 'create' && r.doc) applyCreate(r.token, r.doc)
        else if (r.op === 'update' && r.patch) applyUpdate(r.token, r.patch, r.at)
      } catch {
        // A damaged line is skipped.
      }
    }
  }

  return {
    async createResponse(token, d) {
      const at = new Date().toISOString()
      const row: DevDoc = {
        v: SURVEY_VERSION,
        ...d,
        createdAt: at,
        consentAt: at,
        updatedAt: at,
        screen: 'welcome',
        done: false,
        extra: false,
        answers: {},
        ms: {},
        order: {},
      }
      applyCreate(token, row)
      append(RESPONSES_FILE(), { at, op: 'create', token, doc: row })
    },

    async updateResponse(token, patch) {
      const at = new Date().toISOString()
      if (!applyUpdate(token, patch, at)) return false
      append(RESPONSES_FILE(), { at, op: 'update', token, patch })
      return true
    },

    async deleteResponse(token) {
      docs.delete(token)
      if (!existsSync(RESPONSES_FILE())) return
      const kept = readFileSync(RESPONSES_FILE(), 'utf8')
        .split('\n')
        .filter((line) => line && !line.includes(`"token":"${token}"`))
      writeFileSync(RESPONSES_FILE(), kept.map((l) => l + '\n').join(''))
    },

    async addWaitlist(row) {
      append(WAITLIST_FILE(), { createdAt: new Date().toISOString(), ...row })
    },

    async readAggregate() {
      const all = [...docs.values()]
      if (!all.length) return null
      const vals = (key: string) => all.map((d) => d.answers[key]).filter((x): x is number => typeof x === 'number')
      const top = all.map((d) => d.answers.top1).filter((x): x is string => typeof x === 'string')
      return {
        n: all.length,
        completed: all.filter((d) => d.done).length,
        updatedAt: new Date().toISOString(),
        tension: Object.fromEntries(['t_a', 't_b', 't_c', 't_d'].map((k) => [k, mean(vals(k))])),
        top1: Object.fromEntries(['a', 'b', 'c', 'd'].map((k) => [k, top.length ? top.filter((x) => x === k).length / top.length : 0])),
        friction: Object.fromEntries(['fr_find', 'fr_save', 'fr_decide', 'fr_go', 'fr_after'].map((k) => [k, mean(vals(k))])),
      }
    },
  }
}

// ---- Selection ------------------------------------------------------------------------------------

const g = globalThis as unknown as { __surveyStore?: SurveyStore | null }

export function getStore(): SurveyStore | null {
  if (g.__surveyStore !== undefined) return g.__surveyStore
  const emulator = process.env.SURVEY_FIRESTORE_EMULATOR
  const project = process.env.SURVEY_FIREBASE_PROJECT
  let store: SurveyStore | null = null
  if (emulator) store = firestoreStore(firestoreDb(project || 'demo-survey', emulator))
  else if (project) store = firestoreStore(firestoreDb(project))
  else if (process.env.NODE_ENV !== 'production') store = devStore()
  g.__surveyStore = store
  return store
}
