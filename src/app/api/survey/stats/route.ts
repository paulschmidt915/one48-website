import { failed, gate, json, logFailure } from '@/lib/survey/server/http'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

// GET → { aggregate: {...} | null }, cached for 5 minutes at the edge.
export async function GET(request: Request) {
  const g = gate(request, 'stats')
  if ('response' in g) return g.response
  try {
    return json({ aggregate: await g.store.readAggregate() }, 200, 'public, s-maxage=300')
  } catch (e) {
    logFailure('stats', e)
    return failed()
  }
}
