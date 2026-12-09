// Security rules tests. They need the Firestore emulator (Java), so they are run like this:
//   firebase emulators:exec --only firestore --project demo-survey --config survey/firebase.json "node --test survey/rules.test.mjs"
// Every request is unauthenticated: that is how the website's server talks to Firestore.

import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { after, before, beforeEach, describe, test } from 'node:test'
import { assertFails, assertSucceeds, initializeTestEnvironment } from '@firebase/rules-unit-testing'
import { addDoc, collection, deleteDoc, doc, getDoc, getDocs, setDoc, serverTimestamp, updateDoc } from 'firebase/firestore'

const TOKEN = 'a1b2c3d4e5f60718293a4b5c6d7e8f90'
const OTHER = '0123456789abcdef0123456789abcdef'

let env

before(async () => {
  const rules = readFileSync(new URL('./firestore.rules', import.meta.url), 'utf8')
  const [host, port] = (process.env.FIRESTORE_EMULATOR_HOST ?? '127.0.0.1:8080').split(':')
  env = await initializeTestEnvironment({ projectId: 'demo-survey', firestore: { rules, host, port: Number(port) } })
})

after(async () => {
  await env?.cleanup()
})

beforeEach(async () => {
  await env.clearFirestore()
})

const db = () => env.unauthenticatedContext().firestore()
const response = (token = TOKEN) => doc(db(), 'survey_responses', token)

/** What the server writes at start. */
const newResponse = (over = {}) => ({
  v: 1,
  lang: 'en',
  src: 'm1',
  dev: 'ios',
  arm: '299',
  createdAt: serverTimestamp(),
  consentAt: serverTimestamp(),
  updatedAt: serverTimestamp(),
  screen: 'welcome',
  done: false,
  extra: false,
  answers: {},
  ms: {},
  order: {},
  ...over,
})

/** A stored response, written with the rules switched off. */
async function seed(over = {}, token = TOKEN) {
  await env.withSecurityRulesDisabled(async (ctx) => {
    const t = new Date('2026-12-01T10:00:00Z')
    await setDoc(doc(ctx.firestore(), 'survey_responses', token), newResponse({ createdAt: t, consentAt: t, updatedAt: t, ...over }))
  })
}

const manyKeys = (n) => Object.fromEntries(Array.from({ length: n }, (_, i) => [`k${i}`, 1]))

describe('survey_responses: create', () => {
  test('a valid response can be created', async () => {
    await assertSucceeds(setDoc(response(), newResponse()))
  })

  test('every arm, language and device value is accepted', async () => {
    await assertSucceeds(setDoc(response(OTHER), newResponse({ arm: '199', lang: 'de', dev: 'android', src: '' })))
    await assertSucceeds(setDoc(response('f'.repeat(32)), newResponse({ arm: '499', dev: 'desktop' })))
  })

  test('ids that are not 32 lower-case hex characters are refused', async () => {
    for (const id of ['abc', 'A1B2C3D4E5F60718293A4B5C6D7E8F90', `${TOKEN}0`, TOKEN.slice(1), 'g'.repeat(32), 'my-own-id']) {
      await assertFails(setDoc(response(id), newResponse()))
    }
  })

  test('unknown or missing fields are refused', async () => {
    await assertFails(setDoc(response(), newResponse({ admin: true })))
    const { lang, ...withoutLang } = newResponse()
    await assertFails(setDoc(response(), withoutLang))
    const { arm, ...withoutArm } = newResponse()
    await assertFails(setDoc(response(), withoutArm))
  })

  test('wrong values or types are refused', async () => {
    await assertFails(setDoc(response(), newResponse({ arm: '999' })))
    await assertFails(setDoc(response(), newResponse({ arm: 299 })))
    await assertFails(setDoc(response(), newResponse({ lang: 'fr' })))
    await assertFails(setDoc(response(), newResponse({ dev: 'tv' })))
    await assertFails(setDoc(response(), newResponse({ v: '1' })))
    await assertFails(setDoc(response(), newResponse({ src: 'x'.repeat(25) })))
    await assertFails(setDoc(response(), newResponse({ src: 5 })))
    await assertFails(setDoc(response(), newResponse({ screen: 'x'.repeat(25) })))
    await assertFails(setDoc(response(), newResponse({ done: true })))
    await assertFails(setDoc(response(), newResponse({ extra: 'yes' })))
    await assertFails(setDoc(response(), newResponse({ answers: 'x' })))
    await assertFails(setDoc(response(), newResponse({ answers: manyKeys(61) })))
    await assertFails(setDoc(response(), newResponse({ ms: [] })))
    await assertFails(setDoc(response(), newResponse({ order: manyKeys(61) })))
  })

  test('times must be the server time', async () => {
    await assertFails(setDoc(response(), newResponse({ createdAt: new Date() })))
    await assertFails(setDoc(response(), newResponse({ consentAt: new Date('2020-01-01') })))
    await assertFails(setDoc(response(), newResponse({ updatedAt: null })))
  })
})

describe('survey_responses: read', () => {
  test('nothing can be read, not even an existing response', async () => {
    await seed()
    await assertFails(getDoc(response()))
    await assertFails(getDoc(response(OTHER)))
    await assertFails(getDocs(collection(db(), 'survey_responses')))
  })
})

describe('survey_responses: update', () => {
  test('answers, ms, order, screen and extra can be added with dotted paths', async () => {
    await seed()
    await assertSucceeds(
      updateDoc(response(), {
        screen: 'age',
        'answers.age_band': '20_24',
        'answers.save': ['maps', 'notes'],
        'ms.welcome': 1200,
        'order.top1': ['b', 'a', 'c', 'd'],
        extra: true,
        updatedAt: serverTimestamp(),
      }),
    )
    // A second call merges into the same maps.
    await assertSucceeds(updateDoc(response(), { screen: 'city', 'answers.city': 'vienna', 'ms.age': 800, updatedAt: serverTimestamp() }))
  })

  test('done and doneAt can be set, and done stays true', async () => {
    await seed()
    await assertSucceeds(updateDoc(response(), { screen: 'thanks', done: true, doneAt: serverTimestamp(), updatedAt: serverTimestamp() }))
    await assertSucceeds(updateDoc(response(), { screen: 'thanks', done: true, 'answers.beta_click': 'yes', updatedAt: serverTimestamp() }))
  })

  test('done can never go back to false', async () => {
    await seed({ done: true, doneAt: new Date('2026-12-01T10:05:00Z') })
    await assertFails(updateDoc(response(), { done: false, updatedAt: serverTimestamp() }))
  })

  test('doneAt must be the server time', async () => {
    await seed()
    await assertFails(updateDoc(response(), { done: true, doneAt: new Date(), updatedAt: serverTimestamp() }))
  })

  test('arm, lang, src, dev, v and the times of creation cannot change', async () => {
    await seed()
    await assertFails(updateDoc(response(), { arm: '199', updatedAt: serverTimestamp() }))
    await assertFails(updateDoc(response(), { lang: 'de', updatedAt: serverTimestamp() }))
    await assertFails(updateDoc(response(), { src: 'other', updatedAt: serverTimestamp() }))
    await assertFails(updateDoc(response(), { dev: 'android', updatedAt: serverTimestamp() }))
    await assertFails(updateDoc(response(), { v: 2, updatedAt: serverTimestamp() }))
    await assertFails(updateDoc(response(), { createdAt: serverTimestamp(), updatedAt: serverTimestamp() }))
    await assertFails(updateDoc(response(), { consentAt: serverTimestamp(), updatedAt: serverTimestamp() }))
  })

  test('new top-level fields are refused', async () => {
    await seed()
    await assertFails(updateDoc(response(), { admin: true, updatedAt: serverTimestamp() }))
  })

  test('updatedAt must be set to the server time', async () => {
    await seed()
    await assertFails(updateDoc(response(), { screen: 'age' }))
    await assertFails(updateDoc(response(), { screen: 'age', updatedAt: new Date() }))
  })

  test('wrong types are refused', async () => {
    await seed()
    await assertFails(updateDoc(response(), { answers: 'x', updatedAt: serverTimestamp() }))
    await assertFails(updateDoc(response(), { ms: 5, updatedAt: serverTimestamp() }))
    await assertFails(updateDoc(response(), { order: [], updatedAt: serverTimestamp() }))
    await assertFails(updateDoc(response(), { screen: 5, updatedAt: serverTimestamp() }))
    await assertFails(updateDoc(response(), { extra: 'yes', updatedAt: serverTimestamp() }))
    await assertFails(updateDoc(response(), { answers: manyKeys(61), updatedAt: serverTimestamp() }))
  })

  test('a response that does not exist cannot be updated', async () => {
    await assertFails(updateDoc(response(OTHER), { screen: 'age', updatedAt: serverTimestamp() }))
  })
})

describe('survey_responses: delete', () => {
  test('a response can be deleted by its token', async () => {
    await seed()
    await assertSucceeds(deleteDoc(response()))
    await env.withSecurityRulesDisabled(async (ctx) => {
      const snap = await getDoc(doc(ctx.firestore(), 'survey_responses', TOKEN))
      assert.equal(snap.exists(), false)
    })
  })

  test('deleting a missing response is harmless', async () => {
    await assertSucceeds(deleteDoc(response(OTHER)))
  })

  test('ids that are not tokens cannot be deleted', async () => {
    await assertFails(deleteDoc(response('not-a-token')))
  })
})

describe('survey_waitlist', () => {
  const row = (over = {}) => ({ email: 'someone@example.com', lang: 'de', src: 'm1', createdAt: serverTimestamp(), ...over })
  const list = () => collection(db(), 'survey_waitlist')

  test('a valid row can be added', async () => {
    await assertSucceeds(addDoc(list(), row()))
    await assertSucceeds(addDoc(list(), row({ lang: 'en', src: '' })))
  })

  test('invalid rows are refused', async () => {
    await assertFails(addDoc(list(), row({ email: 'nobody' })))
    await assertFails(addDoc(list(), row({ email: 'a@b' + 'c'.repeat(260) })))
    await assertFails(addDoc(list(), row({ email: '@' })))
    await assertFails(addDoc(list(), row({ email: 5 })))
    await assertFails(addDoc(list(), row({ lang: 'fr' })))
    await assertFails(addDoc(list(), row({ src: 'x'.repeat(25) })))
    await assertFails(addDoc(list(), row({ createdAt: new Date() })))
    await assertFails(addDoc(list(), row({ token: TOKEN })))
    const { src, ...withoutSrc } = row()
    await assertFails(addDoc(list(), withoutSrc))
  })

  test('rows cannot be read, changed or deleted', async () => {
    let id
    await env.withSecurityRulesDisabled(async (ctx) => {
      const ref = await addDoc(collection(ctx.firestore(), 'survey_waitlist'), { email: 'x@y.at', lang: 'en', src: '', createdAt: new Date() })
      id = ref.id
    })
    await assertFails(getDoc(doc(db(), 'survey_waitlist', id)))
    await assertFails(getDocs(list()))
    await assertFails(updateDoc(doc(db(), 'survey_waitlist', id), { email: 'other@y.at' }))
    await assertFails(deleteDoc(doc(db(), 'survey_waitlist', id)))
  })
})

describe('survey_aggregate', () => {
  const live = () => doc(db(), 'survey_aggregate', 'live')

  test('the live aggregate can be read, also before it exists', async () => {
    await assertSucceeds(getDoc(live()))
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'survey_aggregate', 'live'), { n: 3, completed: 2 })
    })
    await assertSucceeds(getDoc(live()))
  })

  test('it cannot be written or deleted', async () => {
    await assertFails(setDoc(live(), { n: 1000, completed: 1000 }))
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'survey_aggregate', 'live'), { n: 3 })
    })
    await assertFails(updateDoc(live(), { n: 4 }))
    await assertFails(deleteDoc(live()))
  })

  test('other documents in the collection are not readable or writable', async () => {
    await assertFails(getDoc(doc(db(), 'survey_aggregate', 'other')))
    await assertFails(setDoc(doc(db(), 'survey_aggregate', 'other'), { n: 1 }))
  })
})

describe('everything else', () => {
  test('other collections are closed', async () => {
    await assertFails(getDoc(doc(db(), 'users', 'x')))
    await assertFails(setDoc(doc(db(), 'users', 'x'), { a: 1 }))
    await assertFails(addDoc(collection(db(), 'survey_other'), { a: 1 }))
    await assertFails(getDocs(collection(db(), 'survey_other')))
  })
})
