import { isFacebook } from '@/lib/connections/meta'
import { reconnectBy } from '@/lib/connections/reconnect'
import { pageView, type Connections, type PageView } from '@/lib/connections/service'

export async function connectedPage(connections: Connections, bakeryId: string): Promise<PageView | null> {
  if (connections.paused || !connections.vault || !isFacebook(connections.providers.facebook)) return null
  const record = await connections.store.get(bakeryId, 'facebook', 'live')
  if (!record?.page || record.status !== 'active' || reconnectBy(record).getTime() <= Date.now()) return null
  return pageView(record.page)
}
