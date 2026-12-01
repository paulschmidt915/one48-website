// Fetch the news sources and turn every feed into the same list of items.

import { XMLParser } from 'fast-xml-parser'
import type { FeedSource } from './sources'

export type Item = {
  /** Stable id: the link, without query or hash. */
  id: string
  source: string
  title: string
  url: string
  /** ISO date, or null when the source has none. */
  date: string | null
  /** What the feed says about the post (up to a few thousand characters), for the summary only. */
  text: string
}

/** How long a fetched feed is reused, in seconds. */
export const feedTtl = 1800
/** Items per source that reach the page. */
const perSource = 10

const xml = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: '@', textNodeName: '#text', processEntities: true })

const ua = 'one48-pulse/1.0 (+https://www.one48.de/pulse)'

async function get(url: string, revalidate = feedTtl): Promise<string> {
  const res = await fetch(url, {
    headers: { 'user-agent': ua, accept: 'application/rss+xml, application/atom+xml, application/xml, text/html;q=0.9, */*;q=0.8' },
    next: { revalidate },
    signal: AbortSignal.timeout(10_000),
  })
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`)
  return res.text()
}

const entities: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', '#39': "'" }

/** Plain text from a bit of HTML: tags out, entities decoded, whitespace collapsed. */
export function plain(html: unknown, max = 400): string {
  const s = String(html ?? '')
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ')
    // Tags, also when an attribute value contains ">" (class="[&>a]:hidden").
    .replace(/<(?:[^>"']|"[^"]*"|'[^']*')*>/g, ' ')
    .replace(/&(#x?[0-9a-f]+|[a-z0-9]+);/gi, (m, e: string) => {
      if (e[0] === '#') {
        const n = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10)
        return Number.isFinite(n) ? String.fromCodePoint(n) : m
      }
      return entities[e.toLowerCase()] ?? m
    })
    .replace(/\s+/g, ' ')
    .trim()
  return s.length > max ? `${s.slice(0, max - 1)}…` : s
}

const text = (v: unknown): string => (v && typeof v === 'object' ? String((v as Record<string, unknown>)['#text'] ?? '') : String(v ?? ''))
const list = <T,>(v: T | T[] | undefined): T[] => (v === undefined ? [] : Array.isArray(v) ? v : [v])

function iso(v: unknown): string | null {
  const t = Date.parse(text(v).trim())
  return Number.isFinite(t) ? new Date(t).toISOString() : null
}

function cleanUrl(u: string, base: string): string {
  try {
    const url = new URL(u.trim(), base)
    url.hash = ''
    url.search = ''
    return url.toString()
  } catch {
    return u.trim()
  }
}

type Row = Record<string, unknown>

function parseRss(body: string, src: FeedSource): Item[] {
  const doc = xml.parse(body) as Row
  const channel = (doc.rss as Row | undefined)?.channel as Row | undefined
  const rdf = doc['rdf:RDF'] as Row | undefined
  const rows = list((channel?.item ?? rdf?.item) as Row | Row[] | undefined)
  return rows.map((r) => {
    const url = cleanUrl(text(r.link) || text(r.guid), src.home)
    return {
      id: url,
      source: src.id,
      title: plain(r.title, 220),
      url,
      date: iso(r.pubDate ?? r['dc:date'] ?? r.published),
      text: plain(text(r['content:encoded'] ?? r.description), 4000).replace(/^arXiv:\S+ Announce Type: \S+ Abstract: /, ''),
    }
  })
}

function parseAtom(body: string, src: FeedSource): Item[] {
  const doc = xml.parse(body) as Row
  const rows = list((doc.feed as Row | undefined)?.entry as Row | Row[] | undefined)
  return rows.map((r) => {
    const links = list(r.link as Row | Row[] | undefined)
    const alt = links.find((l) => !l['@rel'] || l['@rel'] === 'alternate') ?? links[0]
    const url = cleanUrl(String(alt?.['@href'] ?? ''), src.home)
    return {
      id: url,
      source: src.id,
      title: plain(r.title, 220),
      url,
      date: iso(r.published ?? r.updated),
      text: plain(text(r.content ?? r.summary), 4000),
    }
  })
}

const generic = /^(learn more|read more|read the (post|story|blog)|featured|more|continue reading|see more)\b/i

const dateWords = /(?:<time[^>]*>([^<]+)<\/time>|\b((?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\.? \d{1,2}, \d{4}))/i

/** A listing page without a feed: every link to a post, its text as title and the next date after it. */
function parsePage(body: string, src: FeedSource): Item[] {
  const seen = new Map<string, Item>()
  const anchor = /<a\b[^>]*\bhref="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi
  for (let m; (m = anchor.exec(body)); ) {
    const href = m[1]
    if (!src.link?.test(href)) continue
    const raw = plain(m[2], 220)
    const title = generic.test(raw) ? '' : raw
    const url = cleanUrl(href, src.home)
    const known = seen.get(url)
    if (known?.title || !title) {
      if (!known) seen.set(url, { id: url, source: src.id, title: '', url, date: null, text: '' })
      continue
    }
    const after = body.slice(m.index, m.index + 4000)
    const d = dateWords.exec(after)
    seen.set(url, { id: url, source: src.id, title, url, date: d ? iso(d[1] ?? d[2]) : known?.date ?? null, text: '' })
  }
  // A link whose text was only an image gets a later text link's title; drop the rest.
  // Category and tag pages share the post pattern but have one- or two-word names.
  return [...seen.values()].filter((i) => i.title.split(' ').length >= 3)
}

const newestFirst = (a: Item, b: Item) => (b.date ?? '').localeCompare(a.date ?? '')

/** A post's publication date, from the post page itself. */
async function postDate(url: string): Promise<string | null> {
  try {
    const html = await get(url, 86400)
    const m =
      /<meta[^>]+property="article:published_time"[^>]+content="([^"]+)"/i.exec(html) ??
      /"datePublished"\s*:\s*"([^"]+)"/.exec(html) ??
      /<time[^>]+datetime="([^"]+)"/i.exec(html)
    return m ? iso(m[1]) : null
  } catch {
    return null
  }
}

export type FeedResult = { source: string; items: Item[]; ok: boolean }

export async function fetchFeed(src: FeedSource): Promise<FeedResult> {
  try {
    const body = await get(src.url)
    const items = src.kind === 'rss' ? parseRss(body, src) : src.kind === 'atom' ? parseAtom(body, src) : parsePage(body, src)
    // Untitled posts ("-") are not news.
    const clean = items.filter((i) => /[a-z]{2}/i.test(i.title) && i.url.startsWith('http') && (!src.only || src.only.test(i.url)))
    if (src.postDates) await Promise.all(clean.slice(0, perSource).map(async (i) => (i.date ??= await postDate(i.url))))
    const sorted = clean.some((i) => i.date) ? clean.sort(newestFirst) : clean
    return { source: src.id, items: sorted.slice(0, perSource), ok: sorted.length > 0 }
  } catch (err) {
    console.warn(`[pulse] ${src.id}:`, err instanceof Error ? err.message : err)
    return { source: src.id, items: [], ok: false }
  }
}

// ───────── The article itself, for the summary ─────────

/** Words that mark a decision in a long essay: a release held back or delayed, a shutdown, a price. */
const strong = /\b(paus|delay|postpon|withh|held back|hold(?:ing)? back|shut(?:ting)? down|deprecat|retir)\w*/i
const weak = /\b(releas|launch|deploy|pric|availab|announc|decid|commit)\w*/i

/**
 * The paragraphs of a post, cut to `max` characters. A long essay keeps its opening and then the
 * paragraphs that announce something (often far down the page), the clearest decisions first.
 */
function fit(paragraphs: string[], max: number): string {
  const all = paragraphs.join(' ')
  if (all.length <= max) return all
  let used = 0
  let head = 0
  while (head < paragraphs.length && used + paragraphs[head].length < max * 0.35) used += paragraphs[head++].length + 1
  const rest = paragraphs.slice(head).map((p, i) => ({ p, i }))
  const picked = new Set<number>()
  for (const tier of [strong, weak])
    for (const { p, i } of rest)
      if (!picked.has(i) && tier.test(p) && used + p.length <= max) picked.add(i), (used += p.length + 1)
  return [...paragraphs.slice(0, head), '[…]', ...rest.filter(({ i }) => picked.has(i)).map(({ p }) => p)].join(' ')
}

/** The readable text of a post: its paragraphs, without navigation, scripts and footers. */
export async function fetchArticle(url: string, max = 9000): Promise<string> {
  try {
    // Each post is read once (its summary is cached), so a day of reuse is plenty.
    const res = await fetch(url, { headers: { 'user-agent': ua, accept: 'text/html' }, next: { revalidate: 86400 }, signal: AbortSignal.timeout(10_000) })
    if (!res.ok) return ''
    const html = await res.text()
    // The article is where the paragraphs are: join every paragraph and list item of real length,
    // outside navigation and footers (essays often state their decisions in lists).
    const body = html.replace(/<(nav|header|footer|aside|form|svg|noscript|button|script|style)\b[\s\S]*?<\/\1>/gi, ' ')
    const paragraphs = [...body.matchAll(/<(p|li|blockquote)\b[^>]*>([\s\S]*?)<\/\1>/gi)].map((m) => plain(m[2], 2000)).filter((t) => t.length > 50)
    const text = plain(fit(paragraphs, max), max)
    if (text.length > 300) return text
    // Pages rendered in the browser: fall back to the description they give to link previews.
    const meta = /<meta[^>]+(?:name|property)="(?:og:)?description"[^>]+content="([^"]*)"/i.exec(html)
    return plain(meta?.[1] ?? text, max)
  } catch {
    return ''
  }
}
