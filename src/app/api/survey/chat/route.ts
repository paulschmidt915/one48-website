import { chatReply } from '@/lib/survey/server/ai'
import { bad, json, rateLimit, readJson } from '@/lib/survey/server/http'
import { parseChat } from '@/lib/survey/server/validate'

export const runtime = 'nodejs'

// POST { token, lang, screen, next, answers } → { text, source: 'ai' | 'fallback' }.
// Never fails because of the model: any problem gives a static line. The reply is not stored.
export async function POST(request: Request) {
  const limited = rateLimit(request, 'chat')
  if (limited) return limited
  const input = parseChat(await readJson(request))
  if (!input) return bad()
  return json(await chatReply(input))
}
