'use client'

import type { Screen } from '@/lib/survey/definition'
import { solveTools } from './flow'
import { ChoiceDock, PairDock, SolveToolDock, BetaChoiceDock } from './docks/ChipDocks'
import { BetaEmailDock, TextDock } from './docks/InputDocks'
import type { DockProps } from './docks/Frame'
import { GridDock, ScaleDock, SolveRatingDock } from './docks/ScaleDocks'
import { DoneDock, NextDock, StartDock, ThanksDock } from './docks/TailDocks'
import { DONE_ID } from './flow'
import type { Ctx } from './ui'

/** The answer controls of the current step. */
export default function Dock({
  screen,
  id,
  ctx,
  sub,
  onStep,
  start,
}: DockProps & { screen: Screen | undefined; id: string; start: { busy: boolean; error: boolean; run: () => void } }) {
  const p = { ctx, sub, onStep }
  if (id === DONE_ID) return <DoneDock ctx={ctx} />
  if (!screen) return null
  switch (screen.kind) {
    case 'welcome':
      return <StartDock ctx={ctx} busy={start.busy} error={start.error} onStart={start.run} />
    case 'single':
    case 'multi':
    case 'price':
      return <ChoiceDock screen={screen} ctx={ctx} />
    case 'scale':
    case 'freqTop':
      return <ScaleDock screen={screen} ctx={ctx} />
    case 'grid':
      return <GridDock screen={screen} {...p} />
    case 'pair':
      return <PairDock screen={screen} {...p} />
    case 'solve':
      return solveTools(ctx.answers).auto === null && sub === 0 ? <SolveToolDock screen={screen} {...p} /> : <SolveRatingDock screen={screen} ctx={ctx} />
    case 'concept':
      return <NextDock ctx={ctx} />
    case 'text':
      return <TextDock screen={screen} ctx={ctx} />
    case 'beta':
      return sub === 0 ? <BetaChoiceDock screen={screen} {...p} /> : <BetaEmailDock screen={screen} ctx={ctx} />
    case 'thanks':
      return <ThanksDock ctx={ctx} />
  }
}

export type { Ctx }
