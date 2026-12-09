import type { ReactNode } from 'react'
import type { Answers } from '../flow'
import type { Ctx } from '../ui'

/** What a dock gets: the shared context plus the step inside the screen and a way to move to the next step. */
export type DockProps = {
  ctx: Ctx
  sub: number
  /** Go to another step of the same screen (grid row, pair part, beta e-mail) after a short typing pause. */
  onStep: (idx: number) => void
}

export type { Answers }

/** Scrolling body plus pinned actions (Next, Skip), so the buttons never scroll away. */
export function Frame({ children, actions, hint }: { children: ReactNode; actions?: ReactNode; hint?: ReactNode }) {
  return (
    <>
      <div className="sv-dock-body">
        {hint}
        {children}
      </div>
      {actions ? <div className="sv-dock-actions">{actions}</div> : null}
    </>
  )
}

/** Small "2 of 4" hint as segments (grid rows, pair parts). */
export function Segments({ n, at, label }: { n: number; at: number; label: string }) {
  return (
    <div className="sv-seg" role="img" aria-label={label}>
      {Array.from({ length: n }, (_, i) => (
        <span key={i} className={i <= at ? 'is-on' : ''} />
      ))}
    </div>
  )
}
