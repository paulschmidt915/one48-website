'use client'

import { COPY } from '@/lib/survey/definition'
import { ShareButton } from '../ThanksParts'
import { Button, Footer, t, type Ctx } from '../ui'
import { Frame } from './Frame'

export function StartDock({ ctx, busy, error, onStart }: { ctx: Ctx; busy: boolean; error: boolean; onStart: () => void }) {
  return (
    <Frame
      actions={
        <>
          <p className="sv-error" role="status" aria-live="polite">{error ? t(COPY.error, ctx.lang) : ''}</p>
          <Button busy={busy} onClick={onStart}>{t(COPY.welcome.start, ctx.lang)}</Button>
        </>
      }
    >
      {null}
    </Frame>
  )
}

export function NextDock({ ctx }: { ctx: Ctx }) {
  return <Frame actions={<Footer lang={ctx.lang} onNext={() => ctx.advance()} />}>{null}</Frame>
}

/** Thanks: the extras offer and Share. */
export function ThanksDock({ ctx }: { ctx: Ctx }) {
  return (
    <Frame
      actions={
        <>
          <Button onClick={ctx.goExtra}>{t(COPY.thanks.moreYes, ctx.lang)}</Button>
          <Button kind="ghost" onClick={ctx.goDone}>{t(COPY.thanks.moreNo, ctx.lang)}</Button>
        </>
      }
    >
      <ShareButton ctx={ctx} />
    </Frame>
  )
}

export function DoneDock({ ctx }: { ctx: Ctx }) {
  return (
    <Frame>
      <ShareButton ctx={ctx} />
    </Frame>
  )
}
