// Fetching and CSV helpers shared by the data sources.

import https from 'node:https'

const ua = 'one48-pulse/1.0 (+https://www.one48.de/pulse)'

/**
 * A large file, fetched outside Next.js's data cache (which refuses anything over 2 MB and would
 * log an error on every rebuild). Callers cache what they compute from it instead.
 */
export function download(url: string, timeout = 30_000, hops = 3): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const req = https.get(url, { headers: { 'user-agent': ua }, timeout }, (res) => {
      const { statusCode = 0, headers } = res
      if (statusCode >= 300 && statusCode < 400 && headers.location && hops > 0) {
        res.resume()
        return resolve(download(new URL(headers.location, url).href, timeout, hops - 1))
      }
      if (statusCode !== 200) {
        res.resume()
        return reject(new Error(`${url}: HTTP ${statusCode}`))
      }
      const chunks: Buffer[] = []
      res.on('data', (c: Buffer) => chunks.push(c))
      res.on('end', () => resolve(Buffer.concat(chunks)))
      res.on('error', reject)
    })
    req.on('timeout', () => req.destroy(new Error(`${url}: timed out`)))
    req.on('error', reject)
  })
}

export async function get(url: string, revalidate: number, timeout = 12_000): Promise<Response> {
  const res = await fetch(url, { headers: { 'user-agent': ua }, next: { revalidate }, signal: AbortSignal.timeout(timeout) })
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`)
  return res
}

/** Runs a source; logs and returns null when it fails, so one broken source never breaks the page. */
export async function safe<T>(name: string, fn: () => Promise<T>): Promise<T | null> {
  try {
    return await fn()
  } catch (err) {
    console.warn(`[pulse] ${name}:`, err instanceof Error ? err.message : err)
    return null
  }
}

/** A small CSV reader that handles quoted fields with commas and line breaks. */
export function csv(body: string): Record<string, string>[] {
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
  if (!head) return []
  return rest.filter((r) => r.length === head.length).map((r) => Object.fromEntries(head.map((h, i) => [h, r[i]])))
}
