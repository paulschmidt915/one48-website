// Whether the big AI services work right now, from the providers' own status pages.
// Read when the page is built and by /api/pulse/status, which the page asks every few minutes.

import { get, safe } from './http'

export type Level = 'ok' | 'watch' | 'degraded' | 'down'

export type Reading = {
  level: Level
  /** Open incidents, newest first. */
  incidents: { name: string; since: string; level: Level }[]
}

/** `data` is null when the status page could not be read. */
export type Status = { at: string; services: { lab: string; name: string; url: string; data: Reading | null }[] }

type Statuspage = {
  status?: { indicator?: string }
  components?: { name: string; status: string; group?: boolean }[]
  incidents?: { name: string; status: string; impact: string; created_at: string }[]
}

const order: Level[] = ['ok', 'watch', 'degraded', 'down']
const worst = (a: Level, b: Level) => (order.indexOf(a) > order.indexOf(b) ? a : b)

const impact = (i: string): Level => (i === 'critical' || i === 'major' ? 'down' : i === 'minor' ? 'degraded' : 'watch')
const component = (s: string): Level =>
  s === 'major_outage' ? 'down' : s === 'partial_outage' || s === 'degraded_performance' ? 'degraded' : s === 'under_maintenance' ? 'watch' : 'ok'

/** Atlassian Statuspage and incident.io both answer in this shape. */
async function statuspage(url: string, revalidate: number): Promise<Reading> {
  const j = (await (await get(`${url}/api/v2/summary.json`, revalidate, 8000)).json()) as Statuspage
  const incidents = (j.incidents ?? [])
    .filter((i) => i.status !== 'resolved' && i.status !== 'postmortem')
    // A fix that is being watched is no longer an outage.
    .map((i) => ({ name: i.name, since: i.created_at, level: i.status === 'monitoring' ? 'watch' : impact(i.impact) }) as const)
    .sort((a, b) => b.since.localeCompare(a.since))
  let level: Level = 'ok'
  for (const c of j.components ?? []) if (!c.group) level = worst(level, component(c.status))
  for (const i of incidents) level = worst(level, i.level)
  return { level, incidents }
}

type GoogleIncident = { external_desc: string; begin: string; end?: string | null; severity?: string; affected_products?: { title: string }[] }

/** Gemini has no status page of its own; Google Cloud reports the Gemini API. */
async function google(url: string, revalidate: number): Promise<Reading> {
  const list = (await (await get(`${url}/incidents.json`, revalidate, 8000)).json()) as GoogleIncident[]
  const incidents = list
    .filter((i) => !i.end && i.affected_products?.some((p) => /gemini/i.test(p.title)))
    .map((i) => ({ name: i.external_desc, since: i.begin, level: (i.severity === 'high' ? 'down' : i.severity === 'medium' ? 'degraded' : 'watch') as Level }))
    .sort((a, b) => b.since.localeCompare(a.since))
  return { level: incidents.reduce<Level>((l, i) => worst(l, i.level), 'ok'), incidents }
}

const services: { lab: string; name: string; url: string; read: (url: string, revalidate: number) => Promise<Reading> }[] = [
  { lab: 'openai', name: 'ChatGPT & API', url: 'https://status.openai.com', read: statuspage },
  { lab: 'anthropic', name: 'Claude & API', url: 'https://status.claude.com', read: statuspage },
  { lab: 'google', name: 'Gemini API', url: 'https://status.cloud.google.com', read: google },
  { lab: 'mistral', name: 'Vibe & API', url: 'https://status.mistral.ai', read: statuspage },
]

/**
 * `revalidate`: how long a reading is shared. The page asks with its own 30 minutes (a shorter time would
 * rebuild the whole page that often); the browser then asks /api/pulse/status, which shares a minute.
 */
export async function fetchStatus(revalidate = 60): Promise<Status> {
  const data = await Promise.all(services.map((s) => safe(`status:${s.lab}`, () => s.read(s.url, revalidate))))
  return { at: new Date().toISOString(), services: services.map((s, i) => ({ lab: s.lab, name: s.name, url: s.url, data: data[i] })) }
}
