import { bad, failed, gate, json, logFailure, readJson } from '@/lib/survey/server/http'
import { parseBeta } from '@/lib/survey/server/validate'

export const runtime = 'nodejs'

// POST { email, lang, src?, website? } → { ok: true }; the address goes to survey_waitlist, never linked to a response.
export async function POST(request: Request) {
  const g = gate(request, 'beta')
  if ('response' in g) return g.response
  const input = parseBeta(await readJson(request))
  if (!input) return json({ error: 'Please enter a valid e-mail address.' }, 400)
  if (input.honeypot) return json({ ok: true })

  try {
    await g.store.addWaitlist({ email: input.email, lang: input.lang, src: input.src })
  } catch (e) {
    logFailure('beta', e)
    return failed()
  }
  return json({ ok: true })
}
