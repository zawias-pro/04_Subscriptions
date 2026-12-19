export const PRESET_CURRENCIES = ['PLN', 'EUR', 'USD'] as const
export type Currency = string

export const DEFAULT_BASE_CURRENCY: Currency = 'EUR'

export const normalizeCurrencyCode = (value: string): string => value.trim().toUpperCase()

export const isCurrencyCode = (value: string): boolean => /^[A-Z]{3}$/.test(value)

export const STATUSES = ['active', 'paused', 'disabled'] as const
export type Status = (typeof STATUSES)[number]

export const SUBSCRIPTION_TYPES = ['subscription', 'invoice', 'annual_fee'] as const
export type SubscriptionType = (typeof SUBSCRIPTION_TYPES)[number]

export const STATUS_LABELS: Record<Status, string> = {
  active: 'Aktywna',
  paused: 'Wstrzymana',
  disabled: 'Wyłączona',
}

export const TYPE_LABELS: Record<SubscriptionType, string> = {
  subscription: 'Subskrypcja',
  invoice: 'Faktura',
  annual_fee: 'Opłata roczna',
}

export const isManualPaymentType = (type: SubscriptionType): boolean => type !== 'subscription'

export type Subscription = {
  id: string
  user: string
  name: string
  amount: number
  currency: Currency
  cycle_days: number
  anchor: string
  next_payment: string
  end_date: string
  status: Status
  type: SubscriptionType
  notes: string
  lead_days: number
  estimated: boolean
}

export type CurrencyRate = {
  id: string
  user: string
  code: Currency
  rate_to_base: number
}

export type Payment = {
  id: string
  user: string
  subscription: string
  name: string
  amount: number
  currency: Currency
  paid_on: string
  scheduled_for: string
  notes: string
}

export type SubscriptionInput = Omit<Subscription, 'id' | 'user'>

export type PaymentInput = Omit<Payment, 'id' | 'user'>

export type ApiToken = {
  id: string
  user: string
  name: string
  created: string
  last_used_at: string
}

export const ACTION_LOG_ENTITIES = ['payment', 'payment_event', 'currency_rate'] as const
export type ActionLogEntity = (typeof ACTION_LOG_ENTITIES)[number]

export const ACTION_LOG_ACTIONS = ['create', 'update', 'delete'] as const
export type ActionLogAction = (typeof ACTION_LOG_ACTIONS)[number]

export type ActionLogSnapshot = Subscription | Payment | CurrencyRate

export type ActionLogEntry = {
  id: string
  user: string
  entity: ActionLogEntity
  entity_id: string
  action: ActionLogAction
  before: ActionLogSnapshot | null
  after: ActionLogSnapshot | null
  effective_on: string
  created: string
}
