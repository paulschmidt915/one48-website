// The one-off GTA WU e-mail (scripts/gta-mail-email.mjs) to the people who played the game.
//
//   node scripts/gta-mail.mjs --preview <file.html> [--site http://localhost:3000]   write the e-mail to a file
//   node scripts/gta-mail.mjs --test <email>                                          send it to one address
//   node scripts/gta-mail.mjs --send                                                  send it to everyone in the list
//
// The list is private/gta-wu-recipients.txt, one address per line (not in git). Everyone gets their
// own e-mail, so nobody sees the other addresses. Needs RESEND_API_KEY in .env.local, and the images in
// public/email/ live on the site, so push them before sending.

import fs from 'node:fs'
import { Resend } from 'resend'
import { isEmail, newsletter } from '../src/lib/newsletter.ts'
import { gtaEmail } from './gta-mail-email.mjs'

if (fs.existsSync('.env.local')) process.loadEnvFile('.env.local')

const args = process.argv.slice(2)
const value = (flag) => (args.includes(flag) ? args[args.indexOf(flag) + 1] : null)
const stop = (message) => {
  console.error(`\n  ${message}\n`)
  process.exit(1)
}

const listFile = 'private/gta-wu-recipients.txt'
const logFile = 'private/gta-wu-sent.json'
const from = 'Paul Schmidt <paulschmidt@one48.de>'

const preview = value('--preview')
if (preview) {
  const email = gtaEmail(value('--site') ?? newsletter.siteUrl)
  fs.writeFileSync(preview, email.html)
  console.log(`\n  ${email.subject}\n  written to ${preview}\n`)
  process.exit(0)
}

if (!process.env.RESEND_API_KEY) stop('RESEND_API_KEY is missing in .env.local.')
const resend = new Resend(process.env.RESEND_API_KEY)
const email = gtaEmail()

// The images must be live, or the e-mail arrives with empty boxes.
for (const img of ['gta-wu', 'emergence', 'nextup', 'bunch', 'insel']) {
  const res = await fetch(`${newsletter.siteUrl}/email/${img}.jpg`, { method: 'HEAD' }).catch(() => null)
  if (!res?.ok) stop(`${newsletter.siteUrl}/email/${img}.jpg is not live yet. Push and wait for the deploy.`)
}

const message = (to) => ({
  from,
  replyTo: newsletter.replyTo,
  to,
  subject: email.subject,
  html: email.html,
  text: email.text,
})

const test = value('--test')
if (args.includes('--test')) {
  if (!test || !isEmail(test)) stop('--test needs an e-mail address.')
  const { error } = await resend.emails.send({ ...message(test), subject: `[Test] ${email.subject}` })
  if (error) stop(error.message)
  console.log(`\n  Test e-mail sent to ${test}.\n`)
  process.exit(0)
}

if (!args.includes('--send')) stop('Use --preview <file>, --test <email> or --send.')
if (fs.existsSync(logFile)) stop(`Already sent (see ${logFile}). Nothing sent.`)
if (!fs.existsSync(listFile)) stop(`${listFile} is missing.`)

const lines = fs.readFileSync(listFile, 'utf8').split('\n').map((l) => l.trim().toLowerCase()).filter(Boolean)
const recipients = [...new Set(lines)]
const bad = recipients.filter((r) => !isEmail(r))
if (bad.length) stop(`Not an e-mail address: ${bad.join(', ')}`)

// Resend takes up to 100 e-mails per batch call; the key keeps a retry from sending twice.
const sent = []
for (let i = 0; i < recipients.length; i += 100) {
  const chunk = recipients.slice(i, i + 100)
  const { data, error } = await resend.batch.send(chunk.map(message), { idempotencyKey: `gta-wu-2026-11-${i}` })
  if (error) stop(`${error.message} (after ${sent.length} sent)`)
  chunk.forEach((to, j) => sent.push({ to, id: data.data[j]?.id }))
}
fs.writeFileSync(logFile, JSON.stringify({ at: new Date().toISOString(), sent }, null, 2))
console.log(`\n  Sent to ${sent.length} people. Log: ${logFile}\n`)
