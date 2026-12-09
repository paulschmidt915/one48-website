'use client'

import { useRef } from 'react'
import { FREQUENCY, type Screen as Def } from '@/lib/survey/definition'
import { inOrder, solveTools } from '../flow'
import { Footer, ScaleButtons, t } from '../ui'
import { Frame, Segments, type DockProps } from './Frame'

type ScaleDef = Extract<Def, { kind: 'scale' }>
type FreqDef = Extract<Def, { kind: 'freqTop' }>

/** scale and freqTop: a tap answers and the chat moves on. */
export function ScaleDock({ screen, ctx }: { screen: ScaleDef | FreqDef; ctx: DockProps['ctx'] }) {
  const { lang, answers } = ctx
  const v = typeof answers[screen.key] === 'number' ? (answers[screen.key] as number) : undefined
  const revisit = useRef(v !== undefined).current
  const optional = screen.kind === 'scale' && !!screen.optional
  const scale = screen.kind === 'scale' ? screen.scale : FREQUENCY
  return (
    <Frame
      actions={
        revisit || optional ? (
          <Footer lang={lang} hideNext={!revisit} onNext={() => ctx.advance({ [screen.key]: v as number })} onSkip={optional ? () => ctx.advance() : undefined} />
        ) : undefined
      }
    >
      <ScaleButtons scale={scale} value={v} lang={lang} onPick={(n) => ctx.advance({ [screen.key]: n })} label={t(screen.q, lang)} />
    </Frame>
  )
}

type GridDef = Extract<Def, { kind: 'grid' }>

/** One grid row per step. The answers keep their own keys; the last row finishes the screen. */
export function GridDock({ screen, ctx, sub, onStep }: DockProps & { screen: GridDef }) {
  const { lang, answers, orders } = ctx
  const rows = inOrder(screen.rows, (r) => r.key, orders[screen.id])
  const row = rows[sub]
  const v = typeof answers[row.key] === 'number' ? (answers[row.key] as number) : undefined
  const revisit = useRef(v !== undefined).current
  const last = sub === rows.length - 1
  const vals = () => Object.fromEntries(rows.filter((r) => typeof answers[r.key] === 'number').map((r) => [r.key, answers[r.key] as number]))
  const done = (n?: number) => {
    if (last) ctx.advance({ ...vals(), ...(n ? { [row.key]: n } : {}) })
    else onStep(sub + 1)
  }
  return (
    <Frame
      hint={<Segments n={rows.length} at={sub} label={`${sub + 1} / ${rows.length}`} />}
      actions={revisit ? <Footer lang={lang} onNext={() => done()} /> : undefined}
    >
      <ScaleButtons
        scale={screen.scale}
        value={v}
        lang={lang}
        label={t(row.text, lang)}
        onPick={(n) => {
          ctx.answer({ [row.key]: n })
          done(n)
        }}
      />
    </Frame>
  )
}

type SolveDef = Extract<Def, { kind: 'solve' }>

/** The rating of the solve screen. */
export function SolveRatingDock({ screen, ctx }: { screen: SolveDef; ctx: DockProps['ctx'] }) {
  const { lang, answers } = ctx
  const { auto } = solveTools(answers)
  const v = typeof answers[screen.keys.rating] === 'number' ? (answers[screen.keys.rating] as number) : undefined
  const revisit = useRef(v !== undefined).current
  const tool = auto ?? (typeof answers[screen.keys.tool] === 'string' ? (answers[screen.keys.tool] as string) : undefined)
  const go = (n: number) => ctx.advance({ ...(tool ? { [screen.keys.tool]: tool } : {}), [screen.keys.rating]: n })
  return (
    <Frame actions={revisit ? <Footer lang={lang} onNext={() => go(v as number)} /> : undefined}>
      <ScaleButtons scale={screen.scale} value={v} lang={lang} label={t(screen.qRating, lang)} onPick={go} />
    </Frame>
  )
}
