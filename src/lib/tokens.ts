import type PocketBase from 'pocketbase'
import type { ApiToken } from '../domain/types.ts'
import { toApiToken, type ApiTokenRecord } from './records.ts'

export type CreatedApiToken = {
  id: string
  name: string
  token: string
  created: string
}

export const listApiTokens = async (client: PocketBase): Promise<ApiToken[]> => {
  const records = await client.collection('api_tokens').getFullList<ApiTokenRecord>({ sort: '-created' })
  return records.map(toApiToken)
}

export const createApiToken = async (client: PocketBase, name: string): Promise<CreatedApiToken> => {
  const trimmed = name.trim()
  if (!trimmed) throw new Error('Nazwa tokenu jest wymagana.')
  if (trimmed.length > 100) throw new Error('Nazwa tokenu może mieć maksymalnie 100 znaków.')
  const response = await client.send<CreatedApiToken>('/api/subscriptions/tokens', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: trimmed }),
  })
  if (!response || typeof response.token !== 'string' || response.token === '') {
    throw new Error('PocketBase nie zwrócił tokenu.')
  }
  return response
}

export const deleteApiToken = async (client: PocketBase, id: string): Promise<void> => {
  await client.collection('api_tokens').delete(id)
}
