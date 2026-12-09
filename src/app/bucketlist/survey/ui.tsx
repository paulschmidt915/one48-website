'use client'

import { useEffect, useRef, type ReactNode } from 'react'
import { COPY, type L, type Lang, type Scale } from '@/lib/survey/definition'
import type { Answers } from './flow'
import { Check } from './icons'

/** What every screen gets from the runner. */
export type Ctx = {
  lang: Lang
  answers: Answers
  orders: Record<string, string[]>
  arm: string
  src: string
  /** Store answers without leaving (queued). `queue: false` keeps them local while typing. */
  answer: (patch: Answers, opts?: { queue?: boolean; now?: boolean }) => void
  /** Leave the screen, storing `patch`. */
  advance: (patch?: Answers) => void
  goExtra: () => void
  goDone: () => void
  /** True on the very first screen shown after page load (no focus grab). */
  first: boolean
}

export const CONFIRM_MS = 250

export const t = (x: L, lang: Lang) => x[lang]

/** Screen frame: scrolling body plus a pinned footer with the primary button. */
export function Screen({ children, footer, centered }: { children: ReactNode; footer?: ReactNode; centered?: boolean }) {
  return (
    <div className="sv-screen">
      <div className={`sv-main${centered ? ' sv-main--center' : ''}${footer ? '' : ' sv-main--bare'}`}>{children}</div>
      {footer ? <div className="sv-footer">{footer}</div> : null}
    </div>
  )
}

/** Focus the heading when a screen appears so screen readers announce it; never scrolls. */
export function useHeadingFocus<T extends HTMLElement>(skip = false) {
  const ref = useRef<T>(null)
  useEffect(() => {
    if (!skip) ref.current?.focus({ preventScroll: true })
  }, [skip])
  return ref
}

const sizeClass = (text: string) => (text.length > 95 ? ' sv-h--s' : text.length > 48 ? ' sv-h--m' : '')

/** The question: a legend (inside fieldsets) holding the h1. */
export function Question({ text, skipFocus, legend = true, hint }: { text: string; skipFocus?: boolean; legend?: boolean; hint?: string }) {
  const ref = useHeadingFocus<HTMLHeadingElement>(skipFocus)
  const h = (
    <h1 ref={ref} tabIndex={-1} className={`sv-h${sizeClass(text)}`}>
      {text}
    </h1>
  )
  return (
    <>
      {legend ? <legend className="sv-legend">{h}</legend> : h}
      {hint ? <p className="sv-hint">{hint}</p> : null}
    </>
  )
}

export function Button({
  children,
  onClick,
  disabled,
  kind = 'primary',
  type = 'button',
  busy,
}: {
  children: ReactNode
  onClick?: () => void
  disabled?: boolean
  kind?: 'primary' | 'secondary' | 'ghost'
  type?: 'button' | 'submit'
  busy?: boolean
}) {
  return (
    <button type={type} className={`sv-btn sv-btn--${kind}`} onClick={onClick} disabled={disabled || busy} aria-busy={busy || undefined}>
      {children}
    </button>
  )
}

/** Primary Next button (disabled until valid) with an optional Skip under it. */
export function Footer({
  lang,
  onNext,
  nextDisabled,
  nextLabel,
  onSkip,
  hideNext,
}: {
  lang: Lang
  onNext?: () => void
  nextDisabled?: boolean
  nextLabel?: string
  onSkip?: () => void
  hideNext?: boolean
}) {
  return (
    <>
      {!hideNext && (
        <Button onClick={onNext} disabled={nextDisabled}>
          {nextLabel ?? t(COPY.next, lang)}
        </Button>
      )}
      {onSkip && (
        <Button kind="ghost" onClick={onSkip}>
          {t(COPY.skip, lang)}
        </Button>
      )}
    </>
  )
}

export function Chip({
  active,
  onClick,
  children,
  check,
  long,
}: {
  active: boolean
  onClick: () => void
  children: ReactNode
  check?: boolean
  long?: boolean
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      className={`sv-chip${active ? ' is-active' : ''}${long ? ' sv-chip--long' : ''}`}
      onClick={onClick}
    >
      {check ? <span className="sv-chip-box" aria-hidden="true">{active ? <Check size={14} /> : null}</span> : null}
      <span>{children}</span>
    </button>
  )
}

/** Five large numbered buttons, the two end captions under them and the full label of the chosen value. */
export function ScaleButtons({
  scale,
  value,
  onPick,
  lang,
  label,
  hideEnds,
}: {
  scale: Scale
  value: number | undefined
  onPick: (n: number) => void
  lang: Lang
  label?: string
  /** Grid rows: the end captions are shown once above the rows. */
  hideEnds?: boolean
}) {
  return (
    <div className={`sv-scale${hideEnds ? ' sv-scale--compact' : ''}`}>
      <div className="sv-scale-row" role="group" aria-label={label}>
        {[1, 2, 3, 4, 5].map((n) => (
          <button
            key={n}
            type="button"
            className={`sv-num${value === n ? ' is-active' : ''}`}
            aria-pressed={value === n}
            aria-label={`${n}: ${t(scale.labels[n - 1], lang)}`}
            onClick={() => onPick(n)}
          >
            {n}
          </button>
        ))}
      </div>
      {hideEnds ? null : (
        <div className="sv-scale-ends" aria-hidden="true">
          <span>{t(scale.ends[0], lang)}</span>
          <span>{t(scale.ends[1], lang)}</span>
        </div>
      )}
      {value ? (
        <p className="sv-scale-echo" aria-live={hideEnds ? undefined : 'polite'}>
          {t(scale.labels[value - 1], lang)}
        </p>
      ) : null}
    </div>
  )
}

/** A simple five-segment meter. */
export function Meter({ value, label }: { value: number; label?: string }) {
  return (
    <div className="sv-meter" role="img" aria-label={label ?? `${value}/5`}>
      {[1, 2, 3, 4, 5].map((n) => (
        <span key={n} className={n <= value ? 'is-on' : ''} />
      ))}
    </div>
  )
}

export const num1 = (n: number, lang: Lang) => n.toFixed(1).replace('.', lang === 'de' ? ',' : '.')
