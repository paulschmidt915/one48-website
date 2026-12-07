// Small pieces shared by the buckets.

import { useEffect, useRef, useState } from 'react'
import { maker, openLine } from './makers'

export function Bucket({
  title,
  href,
  unit,
  children,
  className,
  id,
}: {
  title: string
  href?: string
  unit?: string
  children?: React.ReactNode
  className?: string
  /** For the jump links at the top. */
  id?: string
}) {
  return (
    <section className={`bucket ${className ?? ''}`} id={id}>
      <h2 className="bucket-head">
        {href ? (
          <a href={href} target="_blank" rel="noopener noreferrer">
            {title}
            <span className="bucket-arrow" aria-hidden>
              ↗
            </span>
          </a>
        ) : (
          title
        )}
        {unit && <span className="bucket-unit">{unit}</span>}
      </h2>
      {children}
    </section>
  )
}

const neutral = '#9aa3ae'
export const labColor = (lab: string | null) => (lab === 'open' ? openLine.color : (lab && maker[lab]?.color) || neutral)
export const labLabel = (lab: string | null, org = '') => (lab === 'open' ? openLine.name : (lab && maker[lab]?.name) || org)

/** The lab's colour; grey for labs without one. */
export function Dot({ lab }: { lab: string | null }) {
  return <span className="dot" style={{ background: labColor(lab) }} aria-hidden />
}

const usd = (n: number) => (n >= 10 ? String(Math.round(n)) : n >= 1 ? String(+n.toFixed(2)) : n.toFixed(2))

/** "$8 / $40": US$ per million tokens in and out. */
export const price = (p: { in: number; out: number } | null) => (p ? `$${usd(p.in)} / $${usd(p.out)}` : '')

/** "1M", "262K". */
export const tokens = (n: number | null) =>
  !n ? '' : n >= 1e6 ? `${Math.floor((n / 1e6) * 10) / 10}M`.replace('.0M', 'M') : `${Math.round(n / 1000)}K`

const short = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'Europe/Vienna' })
export const shortDate = (iso: string) => short.format(new Date(iso))

/** An element's size, kept up to date: charts draw to the space they get. */
export function useSize<T extends HTMLElement>() {
  const ref = useRef<T>(null)
  const [size, setSize] = useState({ w: 0, h: 0 })
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const ro = new ResizeObserver(([e]) => setSize({ w: e.contentRect.width, h: e.contentRect.height }))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  return [ref, size] as const
}


// ───────── Icons: one stroke set, drawn in the text colour ─────────

const paths: Record<string, React.ReactNode> = {
  coding: <path d="m8 8-4 4 4 4M16 8l4 4-4 4" />,
  agents: (
    <>
      <rect x="3" y="7" width="18" height="13" rx="2" />
      <path d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M3 13h18" />
    </>
  ),
  documents: <path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9zM14 3v6h6M8 13h8M8 17h5" />,
  reasoning: <path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0 0 12 3z" />,
  science: <path d="M9 3h6M10 3v6l-5.5 9.5A1.5 1.5 0 0 0 5.8 21h12.4a1.5 1.5 0 0 0 1.3-2.5L14 9V3M7.5 15h9" />,
  math: <path d="M18 5H6l6 7-6 7h12" />,
  facts: <path d="M12 3 5 6v5c0 4.5 3 8.5 7 10 4-1.5 7-5.5 7-10V6zM9 12l2 2 4-4" />,
  research: (
    <>
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-3.5-3.5" />
    </>
  ),
  agent: <path d="M5 3l14 7-6 2-2 6z" />,
  image: (
    <>
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <circle cx="9" cy="10" r="2" />
      <path d="m21 17-5-5-9 8" />
    </>
  ),
  video: (
    <>
      <rect x="3" y="6" width="13" height="12" rx="2" />
      <path d="m16 10 5-3v10l-5-3" />
    </>
  ),
  usage: <path d="M4 18a8 8 0 1 1 16 0M12 18l4-5" />,
  ok: <path d="m5 12 5 5 9-10" />,
  watch: (
    <>
      <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" />
      <circle cx="12" cy="12" r="3" />
    </>
  ),
  alert: <path d="M12 3 2 20h20zM12 10v4M12 17v.01" />,
}

/** A small line icon. With `title` it says what it means; otherwise text beside it does. */
export function Icon({ name, title, className }: { name: string; title?: string; className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={`icon ${className ?? ''}`}
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      role={title ? 'img' : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
    >
      {title && <title>{title}</title>}
      {paths[name]}
    </svg>
  )
}
