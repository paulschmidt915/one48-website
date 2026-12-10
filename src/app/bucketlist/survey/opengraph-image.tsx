import { ImageResponse } from 'next/og'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'

export const alt = 'Quick chat about how you spend your free time. Just 3 minutes.'
export const size = { width: 1200, height: 630 }
export const contentType = 'image/png'

const dataUri = async (file: string) =>
  `data:image/svg+xml;base64,${(await readFile(join(process.cwd(), 'public', 'survey', file))).toString('base64')}`

export default async function Image() {
  const [icon, pin] = await Promise.all([dataUri('app-icon.svg'), dataUri('location.svg')])
  return new ImageResponse(
    (
      <div style={{ width: '100%', height: '100%', display: 'flex', background: '#FAF7F0', color: '#111111', padding: 72 }}>
        <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between', flex: 1 }}>
          <div style={{ display: 'flex', alignItems: 'center' }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={icon} width={72} height={72} alt="" style={{ borderRadius: 20 }} />
            <div style={{ display: 'flex', marginLeft: 20, fontSize: 34, fontWeight: 700 }}>Bucketlist</div>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column' }}>
            <div style={{ display: 'flex', fontSize: 58, lineHeight: 1.12, fontWeight: 700, letterSpacing: -1.5, maxWidth: 740 }}>
              Quick chat about how you spend your free time
            </div>
            <div style={{ display: 'flex', marginTop: 36 }}>
              <div style={{ display: 'flex', background: '#C2F2E4', borderRadius: 999, padding: '14px 30px', fontSize: 32, fontWeight: 600 }}>
                Just 3 minutes. Anonymous.
              </div>
            </div>
          </div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', width: 360 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', width: 340, height: 340, borderRadius: 999, background: '#EDF7BE' }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={pin} width={260} height={260} alt="" />
          </div>
        </div>
      </div>
    ),
    size,
  )
}
