import type { ReactNode } from 'react'

// Lucide-style outline icons, 1.5–2px stroke, no dependency.
function Svg({ children, size = 24, sw = 1.75 }: { children: ReactNode; size?: number; sw?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      {children}
    </svg>
  )
}

export const ArrowLeft = () => (
  <Svg>
    <path d="M19 12H5" />
    <path d="m12 19-7-7 7-7" />
  </Svg>
)
export const Check = ({ size = 18 }: { size?: number }) => (
  <Svg size={size} sw={2.25}>
    <path d="M20 6 9 17l-5-5" />
  </Svg>
)
export const Share = () => (
  <Svg size={20}>
    <path d="M4 12v7a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-7" />
    <path d="m16 6-4-4-4 4" />
    <path d="M12 2v13" />
  </Svg>
)
export const Bookmark = () => (
  <Svg size={26}>
    <path d="M19 21l-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z" />
  </Svg>
)
export const MapIcon = () => (
  <Svg size={26}>
    <path d="M3 6l6-3 6 3 6-3v15l-6 3-6-3-6 3z" />
    <path d="M9 3v15" />
    <path d="M15 6v15" />
  </Svg>
)
export const Clock = () => (
  <Svg size={26}>
    <circle cx="12" cy="12" r="9" />
    <path d="M12 7v5l3 2" />
  </Svg>
)
export const CONCEPT_ICONS = { save: Bookmark, map: MapIcon, now: Clock } as const
