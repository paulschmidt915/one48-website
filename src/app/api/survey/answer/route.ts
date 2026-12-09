import { bad, failed, gate, json, logFailure, readJson } from '@/lib/survey/server/http'
import { parseAnswer } from '@/lib/survey/server/validate'

export const runtime = 'nodejs'

// POST { token, screen, answers?, ms?, order?, done?, extra? } → { ok: true }; 404 for an unknown token.
// Unknown keys and invalid values are dropped, at most 25 keys per call.
export async function POST(request: Request) {
  const g = gate(request, 'answer')
  if ('response' in g) return g.response
  const input = parseAnswer(await readJson(request))
  if (!input) return bad()

  try {
    const found = await g.store.updateResponse(input.token, {
      screen: input.screen,
      answers: input.answers,
      ms: input.ms,
      order: input.order,
      done: input.done,
      extra: input.extra,
    })
    if (!found) return json({ error: 'Unknown survey.' }, 404)
  } catch (e) {
    logFailure('answer', e)
    return failed()
  }
  return json({ ok: true })
}
