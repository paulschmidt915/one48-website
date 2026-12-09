import assert from 'node:assert/strict'
import { test } from 'node:test'
import { PRICE_ARMS } from '../definition'
import type { AnswerSpec } from '../definition'
import {
  checkAnswer,
  cleanDev,
  cleanEmail,
  cleanSource,
  cleanText,
  drawArm,
  isToken,
  makeToken,
  parseAnswer,
  parseBeta,
  parseDelete,
  parseStart,
} from './validate'

const token = 'a'.repeat(32)

test('tokens: 32 lower-case hex only, made tokens pass', () => {
  assert.ok(isToken(token))
  assert.ok(isToken(makeToken()))
  assert.notEqual(makeToken(), makeToken())
  for (const bad of ['', 'A'.repeat(32), 'a'.repeat(31), 'a'.repeat(33), 'g'.repeat(32), `${'a'.repeat(31)}\n`, 42, null, undefined, {}]) {
    assert.equal(isToken(bad), false, String(bad))
  }
  assert.equal(parseDelete({ token }), token)
  assert.equal(parseDelete({ token: 'nope' }), null)
  assert.equal(parseDelete(null), null)
})

test('src and dev: bad values fall back', () => {
  assert.equal(cleanSource('m1'), 'm1')
  assert.equal(cleanSource('a-b_c9'), 'a-b_c9')
  for (const bad of ['M1', 'x'.repeat(25), 'a b', '', 'a/b', 5, null]) assert.equal(cleanSource(bad), '')
  assert.equal(cleanDev('ios'), 'ios')
  assert.equal(cleanDev('desktop'), 'desktop')
  assert.equal(cleanDev('windows-phone'), 'other')
  assert.equal(cleanDev(undefined), 'other')
})

test('start: language is required, honeypot is detected', () => {
  assert.deepEqual(parseStart({ lang: 'de', src: 'm2', dev: 'android' }), { lang: 'de', src: 'm2', dev: 'android', honeypot: false })
  assert.deepEqual(parseStart({ lang: 'en', src: 'BAD!' }), { lang: 'en', src: '', dev: 'other', honeypot: false })
  assert.equal(parseStart({ lang: 'fr' }), null)
  assert.equal(parseStart('x'), null)
  assert.equal(parseStart([]), null)
  assert.equal(parseStart({ lang: 'en', website: 'http://spam' })?.honeypot, true)
  assert.equal(parseStart({ lang: 'en', website: '' })?.honeypot, false)
})

test('options: single option must be allowed, multi lists without duplicates', () => {
  const one: AnswerSpec = { type: 'option', allowed: ['a', 'b'] }
  assert.equal(checkAnswer(one, 'a'), 'a')
  assert.equal(checkAnswer(one, 'c'), undefined)
  assert.equal(checkAnswer(one, 1), undefined)
  assert.equal(checkAnswer(one, ['a']), undefined)

  const many: AnswerSpec = { type: 'options', allowed: ['a', 'b', 'c'], max: 2 }
  assert.deepEqual(checkAnswer(many, ['a', 'b']), ['a', 'b'])
  assert.deepEqual(checkAnswer(many, []), [])
  assert.equal(checkAnswer(many, ['a', 'a']), undefined)
  assert.equal(checkAnswer(many, ['a', 'b', 'c']), undefined)
  assert.equal(checkAnswer(many, ['a', 'z']), undefined)
  assert.equal(checkAnswer(many, ['a', 1]), undefined)
  assert.equal(checkAnswer(many, 'a'), undefined)
})

test('ints: whole numbers in range only', () => {
  const s: AnswerSpec = { type: 'int', min: 1, max: 5 }
  for (const ok of [1, 2, 5]) assert.equal(checkAnswer(s, ok), ok)
  for (const bad of [0, 6, 2.5, '3', NaN, Infinity, null, true]) assert.equal(checkAnswer(s, bad), undefined, String(bad))
})

test('text: trimmed, control characters stripped, 600 characters at most', () => {
  assert.equal(cleanText('  hello  '), 'hello')
  assert.equal(cleanText('a\u0000b\u0007c'), 'abc')
  assert.equal(cleanText('line one\nline two\r\n\tthree'), 'line one line two three')
  assert.equal(cleanText('x'.repeat(700)).length, 600)
  assert.equal([...cleanText('😀'.repeat(700))].length, 600)
  const s: AnswerSpec = { type: 'text', max: 600 }
  assert.equal(checkAnswer(s, '  ok '), 'ok')
  assert.equal(checkAnswer(s, 5), undefined)
})

test('answer: bad token or screen is rejected as a whole', () => {
  assert.equal(parseAnswer(null), null)
  assert.equal(parseAnswer({ token: 'x', screen: 'age' }), null)
  assert.equal(parseAnswer({ token, screen: 'nope' }), null)
  assert.equal(parseAnswer({ token }), null)
})

test('answer: valid keys are kept, others dropped and counted', () => {
  const r = parseAnswer({
    token,
    screen: 'age',
    answers: { age_band: '20_24', city: 'mars', t_a: 4, t_b: 9, evil: 'x', __proto__: 'x', constructor: 'x', save: ['maps', 'notes'], e_today: ' hi\n' },
    ms: { age: 4200, city: -1, welcome: 1.5, nope: 5, tension: 3_600_001, status: 3_600_000 },
    order: { top1: ['b', 'a', 'd', 'c'], save: ['maps', 'maps'], tension: ['t_a', 'zzz'], bad_screen: ['a'] },
    done: true,
    extra: true,
  })
  assert.ok(r)
  assert.deepEqual(r.answers, { age_band: '20_24', t_a: 4, save: ['maps', 'notes'], e_today: 'hi' })
  assert.deepEqual(r.ms, { age: 4200, status: 3_600_000 })
  assert.deepEqual(r.order, { top1: ['b', 'a', 'd', 'c'] })
  assert.equal(r.done, true)
  assert.equal(r.extra, true)
  // city, t_b, evil, constructor, (ms) city, welcome, nope, tension, (order) save, tension, bad_screen
  assert.equal(r.dropped, 11)
  assert.equal(Object.getPrototypeOf(r.answers), Object.prototype)
  assert.equal(({} as Record<string, unknown>).evil, undefined)
})

test('answer: at most 25 keys per call, the rest is dropped', () => {
  const keys = ['t_a', 't_b', 't_c', 't_d', 'fr_find', 'fr_save', 'fr_decide', 'fr_go', 'fr_after', 'f_top', 'solve_main', 'pay_open', 'c_weekly']
  const ms = Object.fromEntries(['welcome', 'age', 'city', 'status', 'out_freq', 'save', 'last_decision', 'phone', 'tension', 'top1', 'f_top', 'solve', 'pay'].map((k) => [k, 10]))
  const r = parseAnswer({ token, screen: 'tension', answers: Object.fromEntries(keys.map((k) => [k, 3])), ms, order: { top1: ['a'], tension: ['t_a'] } })
  assert.ok(r)
  const kept = Object.keys(r.answers).length + Object.keys(r.ms).length + Object.keys(r.order).length
  assert.equal(kept, 25)
  assert.equal(r.dropped, 13 + 13 + 2 - 25)
})

test('answer: done and extra only count when true / boolean', () => {
  const a = parseAnswer({ token, screen: 'thanks', done: 'yes', extra: 'yes' })
  assert.equal(a?.done, false)
  assert.equal(a?.extra, undefined)
  const b = parseAnswer({ token, screen: 'thanks', done: false, extra: false })
  assert.equal(b?.done, false)
  assert.equal(b?.extra, false)
  assert.deepEqual(b?.answers, {})
})

test('e-mail check', () => {
  assert.equal(cleanEmail('  Paul@Example.COM '), 'paul@example.com')
  assert.equal(cleanEmail('a@b.at'), 'a@b.at')
  for (const bad of ['', 'no-at.com', 'a@@b.com', 'a@b@c.com', 'a b@c.com', 'a@b', 'a@b.', '@b.com', 'a@.com', 'a@b..com', 'a@b.c\nd', `${'x'.repeat(250)}@b.com`, 5, null]) {
    assert.equal(cleanEmail(bad), null, String(bad))
  }
  assert.ok(cleanEmail(`${'x'.repeat(64)}@${'d'.repeat(60)}.com`))
  assert.deepEqual(parseBeta({ email: 'a@b.at', lang: 'de', src: 'm1' }), { email: 'a@b.at', lang: 'de', src: 'm1', honeypot: false })
  assert.equal(parseBeta({ email: 'bad', lang: 'de' }), null)
  assert.equal(parseBeta({ email: 'a@b.at', lang: 'xx' }), null)
  assert.equal(parseBeta({ email: 'bad', lang: 'de', website: 'spam' })?.honeypot, true)
})

test('arm drawing is roughly uniform over the three prices', () => {
  const counts: Record<string, number> = Object.fromEntries(PRICE_ARMS.map((a) => [a, 0]))
  for (let i = 0; i < 3000; i++) counts[drawArm()]++
  for (const arm of PRICE_ARMS) {
    assert.ok(counts[arm] > 850 && counts[arm] < 1150, `${arm}: ${counts[arm]}`)
  }
  assert.equal(drawArm(() => 0), '199')
  assert.equal(drawArm(() => 2), '499')
})
