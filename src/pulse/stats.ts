// The leaderboard: Epoch Capabilities Index. Null when the source is down; the page then shows only the link.

import { csv, get, safe } from './http'

export type Ranked = { model: string; org: string; score: number; low: number; high: number; date: string; open: boolean }

export const leaderboardUrl = 'https://epoch.ai/benchmarks/eci'
export const eciCsv = 'https://epoch.ai/data/eci_scores.csv'

export async function eciRows(): Promise<Ranked[]> {
  const res = await get(eciCsv, 3600)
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
    .filter((r) => Number.isFinite(r.score) && r.date)
    .sort((a, b) => b.score - a.score)
}

export async function fetchLeaderboard(): Promise<Ranked[] | null> {
  const rows = await safe('leaderboard', eciRows)
  return rows?.length ? rows.slice(0, 40) : null
}
