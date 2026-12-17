import PocketBase from 'pocketbase'
import { normalizeBaseCurrency } from '../src/domain/operations.ts'
import type { AuthUser } from '../src/lib/records.ts'

export type McpContext = {
  client: PocketBase
  user: AuthUser
}

export class InvalidApiTokenError extends Error {}

const pocketbaseUrl = (): string => {
  const value = process.env.POCKETBASE_URL
  if (!value) throw new Error('POCKETBASE_URL is required')
  return value.replace(/\/+$/, '')
}

export const authenticateApiToken = async (apiToken: string): Promise<McpContext> => {
  if (!apiToken) throw new InvalidApiTokenError('Brak tokenu API.')
  const response = await fetch(`${pocketbaseUrl()}/api/subscriptions/session`, {
    method: 'POST',
    headers: { 'X-API-Token': apiToken },
  })
  if (response.status === 400 || response.status === 401 || response.status === 403) {
    throw new InvalidApiTokenError('Nieprawidłowy token API.')
  }
  if (!response.ok) throw new Error(`PocketBase session exchange failed with status ${response.status}`)
  const session = (await response.json()) as { token?: unknown; record?: unknown }
  if (typeof session.token !== 'string' || !session.record || typeof session.record !== 'object') {
    throw new Error('PocketBase returned an invalid session response.')
  }
  const authRecord = session.record as AuthUser
  const client = new PocketBase(pocketbaseUrl())
  client.autoCancellation(false)
  client.authStore.save(session.token, authRecord)
  const user = await normalizeBaseCurrency(client, authRecord)
  return { client, user }
}
