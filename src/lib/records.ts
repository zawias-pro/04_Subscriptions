import type { RecordModel } from 'pocketbase'
import type {
  ActionLogAction,
  ActionLogEntity,
  ActionLogEntry,
  ActionLogSnapshot,
  ApiToken,
  Currency,
  CurrencyRate,
  Payment,
  Status,
  Subscription,
  SubscriptionType,
} from '../domain/types.ts'

export type AuthUser = RecordModel & {
  email?: string
  base_currency?: Currency
}

export type SubscriptionRecord = RecordModel & {
  user: string
  name: string
  amount: number
  currency: Currency
  cycle_days: number
  anchor: string
  next_payment: string
  end_date?: string
  status: Status
  type: SubscriptionType
  notes: string
  lead_days: number
  estimated: boolean
}

export type RateRecord = RecordModel & {
  user: string
  code: Currency
  rate_to_base: number
}

export type PaymentRecord = RecordModel & {
  user: string
  subscription?: string
  name: string
  amount: number
  currency: Currency
  paid_on: string
  scheduled_for: string
  notes?: string
}

export type ApiTokenRecord = RecordModel & {
  user: string
  name: string
  created: string
  last_used_at?: string
}

export type ActionLogRecord = RecordModel & {
  user: string
  entity: ActionLogEntity
  entity_id: string
  action: ActionLogAction
  before_json?: string
  after_json?: string
  effective_on?: string
  created: string
}

export const pbDateToIso = (value: string | undefined): string => {
  if (!value) return ''
  return value.slice(0, 10)
}

export const isoDateToPb = (value: string): string => (value ? `${value} 00:00:00.000Z` : '')

export const toSubscription = (record: SubscriptionRecord): Subscription => ({
  id: record.id,
  user: record.user,
  name: record.name,
  amount: record.amount,
  currency: record.currency,
  cycle_days: record.cycle_days,
  anchor: record.anchor ?? '',
  next_payment: pbDateToIso(record.next_payment),
  end_date: pbDateToIso(record.end_date),
  status: record.status,
  type: record.type,
  notes: record.notes ?? '',
  lead_days: record.lead_days,
  estimated: Boolean(record.estimated),
})

export const toCurrencyRate = (record: RateRecord): CurrencyRate => ({
  id: record.id,
  user: record.user,
  code: record.code,
  rate_to_base: record.rate_to_base,
})

export const toPayment = (record: PaymentRecord): Payment => ({
  id: record.id,
  user: record.user,
  subscription: record.subscription ?? '',
  name: record.name,
  amount: record.amount,
  currency: record.currency,
  paid_on: pbDateToIso(record.paid_on),
  scheduled_for: pbDateToIso(record.scheduled_for),
  notes: record.notes ?? '',
})

export const toApiToken = (record: ApiTokenRecord): ApiToken => ({
  id: record.id,
  user: record.user,
  name: record.name,
  created: record.created ?? '',
  last_used_at: record.last_used_at ?? '',
})

const parseActionSnapshot = (value: string | undefined): ActionLogSnapshot | null => {
  if (!value) return null
  const parsed = JSON.parse(value) as unknown
  if (!parsed || typeof parsed !== 'object') throw new Error('Niepoprawny snapshot akcji.')
  return parsed as ActionLogSnapshot
}

export const toActionLog = (record: ActionLogRecord): ActionLogEntry => ({
  id: record.id,
  user: record.user,
  entity: record.entity,
  entity_id: record.entity_id,
  action: record.action,
  before: parseActionSnapshot(record.before_json),
  after: parseActionSnapshot(record.after_json),
  effective_on: pbDateToIso(record.effective_on),
  created: record.created,
})

export const errorMessage = (error: unknown): string => {
  if (error && typeof error === 'object') {
    const candidate = error as {
      message?: unknown
      response?: { message?: unknown; data?: Record<string, { message?: unknown }> }
    }
    if (candidate.response?.data) {
      const first = Object.values(candidate.response.data)[0]
      if (typeof first?.message === 'string') return first.message
    }
    if (typeof candidate.response?.message === 'string') return candidate.response.message
    if (typeof candidate.message === 'string') return candidate.message
  }
  return 'Nieznany błąd'
}

export const errorStatus = (error: unknown): number | null => {
  if (error && typeof error === 'object' && 'status' in error) {
    const status = (error as { status?: unknown }).status
    return typeof status === 'number' ? status : null
  }
  return null
}
