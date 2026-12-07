import { fetchStatus } from '@/pulse/status'

// The status card on /pulse asks here every few minutes; the answer is shared for a minute.
export const revalidate = 60

export async function GET() {
  return Response.json(await fetchStatus())
}
