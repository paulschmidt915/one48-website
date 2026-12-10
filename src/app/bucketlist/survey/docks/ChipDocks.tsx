'use client'

import { Fragment, useMemo, useRef, useState, type ReactNode } from 'react'
import { SAVE_OPTIONS, TENSION_BOLD, type Lang, type Opt, type Screen as Def } from '@/lib/survey/definition'
import { inOrder, solveTools } from '../flow'
import { Chip, Footer, t } from '../ui'
import { Frame, Segments, type DockProps } from './Frame'

type Choice = Extract<Def, { kind: 'single' | 'multi' | 'price' }>

/** `text` with the key phrases of tension statement `id` (a top1 option) in bold. */
function boldPhrases(text: string, id: string, lang: Lang): ReactNode {
  const key = `t_${id.slice(-1)}`
  const phrases = (TENSION_BOLD[key]?.[lang] ?? '').split('|').filter((p) => p && text.includes(p))
  if (!phrases.length) return text
  const re = new RegExp(`(${phrases.map((p) => p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})`)
  return text.split(re).map((part, i) => (i % 2 ? <strong key={i}>{part}</strong> : <Fragment key={i}>{part}</Fragment>))
}

function ChipList({ options, label, isActive, onPick, multi, rich }: { options: Opt[]; label: (o: Opt) => string; isActive: (id: string) => boolean; onPick: (o: Opt) => void; multi?: boolean; rich?: (o: Opt, text: string) => ReactNode }) {
  const inline = options.every((o) => Math.max(o.label.en.length, o.label.de.length) <= 14)
  return (
    <div className={inline ? 'sv-chips' : 'sv-list'} role="group">
      {options.map((o) => {
        const text = label(o)
        return (
          <Chip key={o.id} active={isActive(o.id)} check={multi} long={text.length > 60} onClick={() => onPick(o)}>
            {rich ? rich(o, text) : text}
          </Chip>
        )
      })}
    </div>
  )
}

/** single / price: a tap answers and the chat moves on. multi: chips plus Next. */
export function ChoiceDock({ screen, ctx }: { screen: Choice; ctx: DockProps['ctx'] }) {
  const { lang, answers, orders } = ctx
  const multi = screen.kind === 'multi'
  const stored = answers[screen.key]
  const [sel, setSel] = useState<string | string[] | undefined>(multi ? (Array.isArray(stored) ? stored : []) : typeof stored === 'string' ? stored : undefined)
  const revisit = useRef(!multi && typeof stored === 'string').current
  const options = useMemo(() => inOrder<Opt>(screen.options, (o) => o.id, screen.kind === 'price' ? undefined : orders[screen.id]), [screen, orders])
  const optional = screen.kind === 'single' && !!screen.optional

  const toggle = (opt: Opt) => {
    const cur = Array.isArray(sel) ? sel : []
    let next: string[]
    if (cur.includes(opt.id)) next = cur.filter((x) => x !== opt.id)
    else if (opt.exclusive) next = [opt.id]
    else next = [...cur.filter((x) => !screen.options.find((o) => o.id === x)?.exclusive), opt.id]
    next = screen.options.map((o) => o.id).filter((id) => next.includes(id))
    setSel(next)
    ctx.answer({ [screen.key]: next })
  }

  const actions = multi ? (
    <Footer lang={lang} nextDisabled={!(Array.isArray(sel) && sel.length)} onNext={() => ctx.advance({ [screen.key]: sel as string[] })} />
  ) : revisit || optional ? (
    <Footer lang={lang} hideNext={!revisit} onNext={() => ctx.advance({ [screen.key]: sel as string })} onSkip={optional ? () => ctx.advance() : undefined} />
  ) : undefined

  return (
    <Frame actions={actions}>
      <ChipList
        options={options}
        multi={multi}
        label={(o) => t(o.label, lang)}
        rich={screen.id === 'top1' || screen.id === 'e_top2' ? (o, text) => boldPhrases(text, o.id, lang) : undefined}
        isActive={(id) => (multi ? Array.isArray(sel) && sel.includes(id) : sel === id)}
        onPick={(o) => {
          if (multi) return toggle(o)
          setSel(o.id)
          ctx.advance({ [screen.key]: o.id })
        }}
      />
    </Frame>
  )
}

type PairDef = Extract<Def, { kind: 'pair' }>

/** The phone check: two questions one after the other, Skip any time. */
export function PairDock({ screen, ctx, sub, onStep }: DockProps & { screen: PairDef }) {
  const { lang, answers } = ctx
  const part = screen.parts[sub]
  const cur = typeof answers[part.key] === 'string' ? (answers[part.key] as string) : undefined
  const revisit = useRef(cur !== undefined).current
  const last = sub === screen.parts.length - 1
  const finish = (patch: Record<string, string>) => {
    if (last) ctx.advance({ ...Object.fromEntries(screen.parts.filter((p) => typeof answers[p.key] === 'string').map((p) => [p.key, answers[p.key]])), ...patch })
    else onStep(sub + 1)
  }
  return (
    <Frame
      hint={<Segments n={screen.parts.length} at={sub} label={`${sub + 1} / ${screen.parts.length}`} />}
      actions={<Footer lang={lang} hideNext={!revisit} onNext={() => finish({})} onSkip={() => ctx.advance()} />}
    >
      <ChipList
        options={part.options}
        label={(o) => t(o.label, lang)}
        isActive={(id) => cur === id}
        onPick={(o) => {
          ctx.answer({ [part.key]: o.id })
          finish({ [part.key]: o.id })
        }}
      />
    </Frame>
  )
}

/** The tool question of the solve screen (only with two or more tools ticked). */
export function SolveToolDock({ screen, ctx, onStep }: DockProps & { screen: Extract<Def, { kind: 'solve' }> }) {
  const { lang, answers } = ctx
  const { tools } = solveTools(answers)
  const cur = typeof answers[screen.keys.tool] === 'string' ? (answers[screen.keys.tool] as string) : undefined
  const revisit = useRef(cur !== undefined && tools.includes(cur)).current
  const options = SAVE_OPTIONS.filter((o) => tools.includes(o.id))
  return (
    <Frame actions={revisit ? <Footer lang={lang} onNext={() => onStep(1)} /> : undefined}>
      <ChipList
        options={options}
        label={(o) => t(o.label, lang)}
        isActive={(id) => cur === id}
        onPick={(o) => {
          ctx.answer({ [screen.keys.tool]: o.id })
          onStep(1)
        }}
      />
    </Frame>
  )
}

type BetaDef = Extract<Def, { kind: 'beta' }>

/** The yes/no tap of the beta question; "yes" is stored first, then the e-mail step follows. */
export function BetaChoiceDock({ screen, ctx, onStep }: DockProps & { screen: BetaDef }) {
  const { lang, answers } = ctx
  const cur = answers[screen.key]
  const pick = (c: 'yes' | 'no') => {
    // the tap is stored (and sent right away) before any e-mail can be sent
    ctx.answer({ [screen.key]: c }, { now: true })
    if (c === 'no') ctx.advance({ [screen.key]: 'no' })
    else onStep(1)
  }
  return (
    <Frame>
      <div className="sv-list" role="group">
        <Chip active={cur === 'yes'} onClick={() => pick('yes')}>{t(screen.yes, lang)}</Chip>
        <Chip active={cur === 'no'} onClick={() => pick('no')}>{t(screen.no, lang)}</Chip>
      </div>
    </Frame>
  )
}
