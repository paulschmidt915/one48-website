import { bad, failed, gate, json, logFailure, readJson } from '@/lib/survey/server/http'
import { parseDelete } from '@/lib/survey/server/validate'

export const runtime = 'nodejs'

// POST { token } → { ok: true }; the token is the secret that proves it is your response.
export async function POST(request: Request) {
  const g = gate(request, 'delete')
  if ('response' in g) return g.response
  const token = parseDelete(await readJson(request))
  if (!token) return bad()

  try {
    await g.store.deleteResponse(token)
  } catch (e) {
    logFailure('delete', e)
    return failed()
  }
  return json({ ok: true })
}
