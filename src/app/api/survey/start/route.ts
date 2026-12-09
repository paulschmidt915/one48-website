import { bad, failed, gate, json, logFailure, readJson } from '@/lib/survey/server/http'
import { drawArm, makeToken, parseStart } from '@/lib/survey/server/validate'

export const runtime = 'nodejs'

// POST { lang, src?, dev?, website? } → { token, arm }; creates the response document.
export async function POST(request: Request) {
  const g = gate(request, 'start')
  if ('response' in g) return g.response
  const input = parseStart(await readJson(request))
  if (!input) return bad()

  const token = makeToken()
  const arm = drawArm()
  // Honeypot: look like success, store nothing.
  if (input.honeypot) return json({ token, arm })

  try {
    await g.store.createResponse(token, { lang: input.lang, src: input.src, dev: input.dev, arm })
  } catch (e) {
    logFailure('start', e)
    return failed()
  }
  return json({ token, arm })
}
