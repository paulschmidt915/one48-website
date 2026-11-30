// The leaderboard (Epoch Capabilities Index) and the papers of the day (Hugging Face Daily Papers).
// Each returns null when its source is down; the page then shows only the link to it.

const ua = 'one48-pulse/1.0 (+https://www.one48.de/pulse)'

async function get(url: string, revalidate: number): Promise<Response> {
  const res = await fetch(url, { headers: { 'user-agent': ua }, next: { revalidate }, signal: AbortSignal.timeout(12_000) })
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`)
  return res
}

async function safe<T>(name: string, fn: () => Promise<T>): Promise<T | null> {
  try {
    return await fn()
  } catch (err) {
    console.warn(`[pulse] ${name}:`, err instanceof Error ? err.message : err)
    return null
  }
}

/** A small CSV reader that handles quoted fields with commas and line breaks. */
function csv(body: string): Record<string, string>[] {
  const rows: string[][] = []
  let row: string[] = []
  let field = ''
  let quoted = false
  for (let i = 0; i < body.length; i++) {
    const c = body[i]
    if (quoted) {
      if (c === '"' && body[i + 1] === '"') (field += '"'), i++
      else if (c === '"') quoted = false
      else field += c
    } else if (c === '"') quoted = true
    else if (c === ',') row.push(field), (field = '')
    else if (c === '\n') row.push(field), rows.push(row), (row = []), (field = '')
    else if (c !== '\r') field += c
  }
  if (field || row.length) row.push(field), rows.push(row)
  const [head, ...rest] = rows
  return rest.filter((r) => r.length === head.length).map((r) => Object.fromEntries(head.map((h, i) => [h, r[i]])))
}

// ───────── Leaderboard ─────────

export type Ranked = { model: string; org: string; score: number; low: number; high: number; date: string; open: boolean }

export const leaderboardUrl = 'https://epoch.ai/benchmarks/eci'

async function leaderboard(): Promise<Ranked[]> {
  const res = await get('https://epoch.ai/data/eci_scores.csv', 3600)
  return csv(await res.text())
    .map((r) => ({
      model: r['Display name'] || r.Model,
      org: r.Organization,
      score: Number(r.eci),
      low: Number(r.eci_ci_low),
      high: Number(r.eci_ci_high),
      date: r.date,
      open: /open/i.test(r['Accessibility group'] ?? ''),
    }))
    .filter((r) => Number.isFinite(r.score))
    .sort((a, b) => b.score - a.score)
    .slice(0, 40)
}

// ───────── Papers ─────────

export type Paper = { title: string; url: string; upvotes: number; summary: string | null; org: string | null }

export const papersUrl = 'https://huggingface.co/papers'

async function papers(): Promise<Paper[]> {
  type P = {
    title?: string
    paper: { id: string; title: string; upvotes?: number; ai_summary?: string; summary?: string }
    organization?: { fullname?: string; name?: string }
  }
  const res = await get('https://huggingface.co/api/daily_papers?limit=40', 1800)
  const d = (await res.json()) as P[]
  const first = (s?: string) => (s ? s.replace(/\s+/g, ' ').trim().split(/(?<=\.)\s/)[0] : null)
  return d
    .map((p) => ({
      title: (p.title ?? p.paper.title).replace(/\s+/g, ' ').trim(),
      url: `https://huggingface.co/papers/${p.paper.id}`,
      upvotes: p.paper.upvotes ?? 0,
      // Hugging Face writes a one-sentence AI summary of every paper; the abstract's first sentence is the fallback.
      summary: p.paper.ai_summary?.trim() || first(p.paper.summary),
      org: p.organization?.fullname ?? p.organization?.name ?? null,
    }))
    .sort((a, b) => b.upvotes - a.upvotes)
    .slice(0, 8)
}

export type Boards = { leaderboard: Ranked[] | null; papers: Paper[] | null }

export async function fetchBoards(): Promise<Boards> {
  const [l, p] = await Promise.all([safe('leaderboard', leaderboard), safe('papers', papers)])
  return { leaderboard: l?.length ? l : null, papers: p?.length ? p : null }
}
