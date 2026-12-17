import type PocketBase from 'pocketbase'
import {
  DEFAULT_BASE_CURRENCY,
  STATUSES,
  SUBSCRIPTION_TYPES,
  isCurrencyCode,
  isManualPaymentType,
  type Currency,
  type CurrencyRate,
  type Payment,
  type PaymentInput,
  type Subscription,
  type SubscriptionInput,
} from './types.ts'
import {
  anchorLabel,
  effectiveCycleDays,
  isDateAlignedWithAnchor,
  isValidAnchor,
  isValidIsoDate,
  nextPaymentAfterPaid,
  todayIsoDate,
  todayIsoDateInWarsaw,
} from './schedule.ts'
import { roundRate, usedCurrenciesWithoutRate } from './money.ts'
import {
  isoDateToPb,
  toCurrencyRate,
  toPayment,
  toSubscription,
  type AuthUser,
  type PaymentRecord,
  type RateRecord,
  type SubscriptionRecord,
} from '../lib/records.ts'

export type PaidResult = {
  nextPayment: string
  skipped: number
}

export type PastDuePolicy = 'generate' | 'skip'

const pastDueErrorMessage =
  'Pozycja byłaby aktywną subskrypcją z zaległym terminem. Wybierz past_due: "skip" (przenieś termin na przyszłość bez zaległych płatności) albo "generate" (zostaw termin i wygeneruj zaległe płatności).'

export const needsPastDueDecision = (
  previous: Pick<Subscription, 'type' | 'status' | 'next_payment'> | null,
  next: Pick<SubscriptionInput, 'type' | 'status' | 'next_payment'>,
  today: string = todayIsoDateInWarsaw(),
): boolean => {
  if (!next.next_payment || next.type !== 'subscription' || next.status !== 'active') return false
  if (next.next_payment > today) return false
  if (
    previous &&
    previous.type === 'subscription' &&
    previous.status === 'active' &&
    previous.next_payment === next.next_payment
  ) {
    return false
  }
  return true
}

export const skipPastDue = (input: SubscriptionInput, today: string = todayIsoDateInWarsaw()): SubscriptionInput => {
  const { nextPayment } = nextPaymentAfterPaid(input.next_payment, input.cycle_days, input.anchor, today)
  return { ...input, next_payment: nextPayment }
}

export type PaymentUpdateInput = Omit<PaymentInput, 'subscription'>

export type RateInput = {
  code: Currency
  rate_to_base: number
}

export type SettingsResult = {
  authUser: AuthUser
  subscriptions: Subscription[]
  rates: CurrencyRate[]
}

export const normalizeSubscriptionInput = (input: SubscriptionInput): SubscriptionInput => {
  if (!input.name.trim()) throw new Error('Nazwa pozycji jest wymagana.')
  if (input.name.trim().length > 200) throw new Error('Nazwa pozycji może mieć maksymalnie 200 znaków.')
  if (!Number.isFinite(input.amount) || input.amount < 0.01) {
    throw new Error('Kwota pozycji musi wynosić co najmniej 0,01.')
  }
  if (!isCurrencyCode(input.currency)) throw new Error('Niepoprawny kod waluty.')
  if (!Number.isInteger(input.cycle_days) || input.cycle_days < 1 || input.cycle_days > 3660) {
    throw new Error('Cykl musi być liczbą całkowitą od 1 do 3660.')
  }
  const anchor = input.anchor.trim()
  if (!isValidAnchor(anchor)) throw new Error(`Nieznana kotwica daty: „${anchor}”.`)
  const cycleDays = effectiveCycleDays(input.cycle_days, anchor)
  if (cycleDays > 3660) throw new Error('Efektywny cykl nie może przekraczać 3660 dni.')
  if (!isValidIsoDate(input.next_payment) && input.next_payment !== '') {
    throw new Error(`Niepoprawna data: „${input.next_payment}”.`)
  }
  if (input.next_payment !== '' && !isDateAlignedWithAnchor(input.next_payment, anchor)) {
    throw new Error(`Data musi być zgodna z kotwicą: ${anchorLabel(anchor)}.`)
  }
  if (!(STATUSES as readonly string[]).includes(input.status)) {
    throw new Error('Niepoprawny status pozycji.')
  }
  if (!(SUBSCRIPTION_TYPES as readonly string[]).includes(input.type)) {
    throw new Error('Niepoprawny typ pozycji.')
  }
  if (!Number.isInteger(input.lead_days) || input.lead_days < 0 || input.lead_days > 3660) {
    throw new Error('Wyprzedzenie musi być liczbą całkowitą od 0 do 3660 dni.')
  }
  if (typeof input.estimated !== 'boolean') throw new Error('Pole kwoty orientacyjnej musi być typu boolean.')
  if (input.notes.length > 2000) throw new Error('Uwagi mogą mieć maksymalnie 2000 znaków.')
  return {
    ...input,
    name: input.name.trim(),
    anchor,
    cycle_days: cycleDays,
    notes: input.notes.trim(),
  }
}

const subscriptionPayload = (input: SubscriptionInput) => ({
  name: input.name,
  amount: input.amount,
  currency: input.currency,
  cycle_days: input.cycle_days,
  anchor: input.anchor,
  next_payment: isoDateToPb(input.next_payment),
  status: input.status,
  type: input.type,
  notes: input.notes,
  lead_days: input.lead_days,
  estimated: input.estimated,
})

export const normalizePaymentInput = (input: PaymentUpdateInput): PaymentUpdateInput => {
  const name = input.name.trim()
  if (!name) throw new Error('Nazwa płatności jest wymagana.')
  if (name.length > 200) throw new Error('Nazwa płatności może mieć maksymalnie 200 znaków.')
  if (!Number.isFinite(input.amount) || input.amount < 0.01) {
    throw new Error('Kwota płatności musi wynosić co najmniej 0,01.')
  }
  if (!isCurrencyCode(input.currency)) throw new Error('Niepoprawny kod waluty.')
  if (!isValidIsoDate(input.paid_on)) throw new Error('Podaj poprawną datę opłacenia.')
  if (!isValidIsoDate(input.scheduled_for)) throw new Error('Podaj poprawną datę terminu.')
  return {
    name,
    amount: input.amount,
    currency: input.currency,
    paid_on: input.paid_on,
    scheduled_for: input.scheduled_for,
  }
}

const paymentPayload = (input: PaymentUpdateInput) => ({
  name: input.name,
  amount: input.amount,
  currency: input.currency,
  paid_on: isoDateToPb(input.paid_on),
  scheduled_for: isoDateToPb(input.scheduled_for),
})

export const normalizeBaseCurrency = async (client: PocketBase, user: AuthUser): Promise<AuthUser> => {
  if (user.base_currency) {
    if (!isCurrencyCode(user.base_currency)) {
      throw new Error(`Niepoprawna waluta bazowa konta: „${user.base_currency}”.`)
    }
    return user
  }
  await client.collection('users').update(user.id, { base_currency: DEFAULT_BASE_CURRENCY })
  await client.collection('users').authRefresh()
  return client.authStore.record as AuthUser
}

export const saveSubscriptionOperation = async (
  client: PocketBase,
  user: AuthUser,
  input: SubscriptionInput,
  id?: string,
  pastDuePolicy?: PastDuePolicy,
): Promise<Subscription> => {
  const previous = id
    ? toSubscription((await client.collection('subscriptions').getOne(id)) as SubscriptionRecord)
    : null
  let normalized = normalizeSubscriptionInput(input)
  const requestOptions: { query?: Record<string, string> } = {}
  if (needsPastDueDecision(previous, normalized)) {
    if (!pastDuePolicy) throw new Error(pastDueErrorMessage)
    if (pastDuePolicy === 'skip') {
      normalized = skipPastDue(normalized)
    } else {
      requestOptions.query = { past_due: 'generate' }
    }
  }
  const payload = subscriptionPayload(normalized)
  const record = id
    ? ((await client
        .collection('subscriptions')
        .update(id, payload, requestOptions)) as SubscriptionRecord)
    : ((await client
        .collection('subscriptions')
        .create({ ...payload, user: user.id }, requestOptions)) as SubscriptionRecord)
  return toSubscription(record)
}

export const deleteSubscriptionOperation = async (client: PocketBase, id: string): Promise<void> => {
  await client.collection('subscriptions').delete(id)
}

export const markPaidOperation = async (
  client: PocketBase,
  user: AuthUser,
  item: Subscription,
  paidOn: string = todayIsoDate(),
): Promise<PaidResult> => {
  if (!isManualPaymentType(item.type)) {
    throw new Error('Subskrypcje są oznaczane jako zapłacone automatycznie w terminie.')
  }
  if (!item.next_payment) throw new Error('Pozycja nie ma daty następnej płatności.')
  if (!isValidIsoDate(paidOn)) throw new Error('Podaj poprawną datę opłacenia.')
  const { nextPayment, skipped } = nextPaymentAfterPaid(item.next_payment, item.cycle_days, item.anchor, paidOn)
  const batch = client.createBatch()
  batch.collection('payments').create({
    user: user.id,
    subscription: item.id,
    name: item.name,
    amount: item.amount,
    currency: item.currency,
    paid_on: isoDateToPb(paidOn),
    scheduled_for: isoDateToPb(item.next_payment),
  })
  batch.collection('subscriptions').update(item.id, { next_payment: isoDateToPb(nextPayment) })
  await batch.send()
  return { nextPayment, skipped }
}

export const addPaymentOperation = async (
  client: PocketBase,
  user: AuthUser,
  item: Subscription,
  input: PaymentUpdateInput,
): Promise<Payment> => {
  if (!isManualPaymentType(item.type)) {
    throw new Error('Płatności subskrypcji dodaje automatycznie cron; możesz edytować lub usunąć istniejące.')
  }
  if (!input.scheduled_for) {
    if (!item.next_payment) {
      throw new Error('Pozycja nie ma daty następnej płatności; podaj termin płatności.')
    }
    input = { ...input, scheduled_for: item.next_payment }
  }
  const payload = paymentPayload(normalizePaymentInput(input))
  const record = (await client.collection('payments').create({
    ...payload,
    user: user.id,
    subscription: item.id,
  })) as PaymentRecord
  return toPayment(record)
}

export const updatePaymentOperation = async (
  client: PocketBase,
  id: string,
  input: PaymentUpdateInput,
): Promise<Payment> => {
  const payload = paymentPayload(normalizePaymentInput(input))
  const record = (await client.collection('payments').update(id, payload)) as PaymentRecord
  return toPayment(record)
}

export const deletePaymentOperation = async (client: PocketBase, id: string): Promise<void> => {
  await client.collection('payments').delete(id)
}

export const saveSettingsOperation = async (
  client: PocketBase,
  user: AuthUser,
  baseCurrency: Currency,
  desiredRates: RateInput[],
): Promise<SettingsResult> => {
  if (!isCurrencyCode(baseCurrency)) throw new Error('Niepoprawny kod waluty bazowej.')
  const wanted = new Map<Currency, number>()
  for (const item of desiredRates) {
    if (item.code === baseCurrency) continue
    if (!isCurrencyCode(item.code)) throw new Error(`Niepoprawny kod waluty: ${item.code}.`)
    const rate = roundRate(item.rate_to_base)
    if (!Number.isFinite(rate) || rate <= 0) {
      throw new Error(`Kurs dla ${item.code} po zaokrągleniu do 4 miejsc musi być większy od 0.`)
    }
    wanted.set(item.code, rate)
  }
  const [subscriptionRecords, rateRecords] = await Promise.all([
    client.collection('subscriptions').getFullList<SubscriptionRecord>({ sort: 'name' }),
    client.collection('currency_rates').getFullList<RateRecord>({ sort: 'code' }),
  ])
  const currentSubscriptions = subscriptionRecords.map(toSubscription)
  const currentRates = rateRecords.map(toCurrencyRate)
  const missing = usedCurrenciesWithoutRate(currentSubscriptions, baseCurrency, [...wanted.keys()])
  if (missing.length > 0) {
    const details = missing.map((item) => `${item.code} (${item.names.join(', ')})`).join('; ')
    throw new Error(`Nie można usunąć kursu dla waluty używanej w pozycjach: ${details}.`)
  }
  const existing = new Map(currentRates.map((rate) => [rate.code, rate]))
  const baseChanged = (user.base_currency ?? DEFAULT_BASE_CURRENCY) !== baseCurrency
  const batch = client.createBatch()
  if (baseChanged) {
    batch.collection('users').update(user.id, { base_currency: baseCurrency })
  }
  for (const [code, rate] of wanted) {
    const current = existing.get(code)
    if (current) {
      batch.collection('currency_rates').update(current.id, { rate_to_base: rate })
    } else {
      batch.collection('currency_rates').create({ user: user.id, code, rate_to_base: rate })
    }
  }
  for (const rate of currentRates) {
    if (!wanted.has(rate.code)) batch.collection('currency_rates').delete(rate.id)
  }
  await batch.send()
  if (baseChanged) {
    try {
      await client.collection('users').authRefresh()
    } catch {
      const fallback = (client.authStore.record as AuthUser | null) ?? user
      client.authStore.save(client.authStore.token, { ...fallback, base_currency: baseCurrency })
    }
  }
  const latestRateRecords = await client.collection('currency_rates').getFullList<RateRecord>({ sort: 'code' })
  return {
    authUser: (client.authStore.record as AuthUser | null) ?? { ...user, base_currency: baseCurrency },
    subscriptions: currentSubscriptions,
    rates: latestRateRecords.map(toCurrencyRate),
  }
}
