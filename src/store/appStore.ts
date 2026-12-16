import { create } from 'zustand'
import type PocketBase from 'pocketbase'
import {
  DEFAULT_BASE_CURRENCY,
  isCurrencyCode,
  isManualPaymentType,
  type Currency,
  type CurrencyRate,
  type Payment,
  type PaymentInput,
  type Subscription,
  type SubscriptionInput,
} from '../domain/types.ts'
import { isValidIsoDate, nextPaymentAfterPaid, todayIsoDate } from '../domain/schedule.ts'
import { roundRate, usedCurrenciesWithoutRate } from '../domain/money.ts'
import { pb } from '../lib/pocketbase.ts'
import {
  errorMessage,
  errorStatus,
  isoDateToPb,
  toCurrencyRate,
  toPayment,
  toSubscription,
  type AuthUser,
  type PaymentRecord,
  type RateRecord,
  type SubscriptionRecord,
} from '../lib/records.ts'

type PaidResult = {
  nextPayment: string
  skipped: number
}

type AppState = {
  authUser: AuthUser | null
  isAuthChecked: boolean
  subscriptions: Subscription[]
  rates: CurrencyRate[]
  payments: Payment[]
  dataLoaded: boolean
  error: string | null
  initialize: () => Promise<void>
  login: (email: string, password: string) => Promise<void>
  logout: () => void
  loadData: () => Promise<void>
  retryLoad: () => Promise<void>
  clearError: () => void
  reportError: (message: string) => void
  saveSettings: (baseCurrency: Currency, rates: Array<{ code: Currency; rate_to_base: number }>) => Promise<void>
  saveSubscription: (input: SubscriptionInput, id?: string) => Promise<void>
  deleteSubscription: (id: string) => Promise<void>
  markPaid: (id: string) => Promise<PaidResult>
  addPayment: (input: PaymentInput) => Promise<void>
  updatePayment: (id: string, input: Omit<PaymentInput, 'subscription'>) => Promise<void>
  deletePayment: (id: string) => Promise<void>
}

const toPayload = (input: SubscriptionInput) => ({
  name: input.name.trim(),
  amount: input.amount,
  currency: input.currency,
  cycle_days: input.cycle_days,
  anchor: input.anchor.trim(),
  next_payment: isoDateToPb(input.next_payment),
  status: input.status,
  type: input.type,
  notes: input.notes.trim(),
  lead_days: input.lead_days,
  estimated: input.estimated,
})

const toPaymentPayload = (input: Omit<PaymentInput, 'subscription'>) => {
  if (!input.name.trim()) throw new Error('Nazwa płatności jest wymagana.')
  if (!Number.isFinite(input.amount) || input.amount < 0.01) {
    throw new Error('Kwota płatności musi wynosić co najmniej 0,01.')
  }
  if (!isCurrencyCode(input.currency)) throw new Error('Niepoprawny kod waluty.')
  if (!isValidIsoDate(input.paid_on)) throw new Error('Podaj poprawną datę opłacenia.')
  if (input.scheduled_for !== '' && !isValidIsoDate(input.scheduled_for)) {
    throw new Error('Podaj poprawną datę terminu.')
  }
  return {
    name: input.name.trim(),
    amount: input.amount,
    currency: input.currency,
    paid_on: isoDateToPb(input.paid_on),
    scheduled_for: isoDateToPb(input.scheduled_for),
  }
}

const normalizeBaseCurrency = async (client: PocketBase, user: AuthUser): Promise<AuthUser> => {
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

const createAppStore = (client: PocketBase) => {
  let loadGeneration = 0

  return create<AppState>((set, get) => ({
    authUser: client.authStore.record as AuthUser | null,
    isAuthChecked: false,
    subscriptions: [],
    rates: [],
    payments: [],
    dataLoaded: false,
    error: null,

    initialize: async () => {
      const generation = ++loadGeneration
      if (!client.authStore.record) {
        set({ isAuthChecked: true, authUser: null })
        return
      }
      try {
        await client.collection('users').authRefresh()
      } catch (error) {
        const status = errorStatus(error)
        if (status !== null && status >= 400 && status < 500) {
          client.authStore.clear()
        } else {
          set({ error: errorMessage(error) })
        }
      }
      if (generation !== loadGeneration) return
      const user = client.authStore.record as AuthUser | null
      set({ isAuthChecked: true, authUser: user })
      if (user && client.authStore.isValid) {
        try {
          await get().loadData()
        } catch (error) {
          if (get().authUser) set({ error: errorMessage(error) })
        }
      }
    },

    login: async (email, password) => {
      set({ error: null })
      const auth = await client.collection('users').authWithPassword<AuthUser>(email, password)
      set({ authUser: auth.record, dataLoaded: false })
      try {
        await get().loadData()
      } catch (error) {
        set({ error: errorMessage(error) })
      }
    },

    logout: () => {
      loadGeneration += 1
      client.authStore.clear()
      set({ authUser: null, subscriptions: [], rates: [], payments: [], dataLoaded: false, error: null })
    },

    loadData: async () => {
      const generation = ++loadGeneration
      const current = get().authUser ?? (client.authStore.record as AuthUser | null)
      if (!current) throw new Error('Brak zalogowanego użytkownika.')
      const user = await normalizeBaseCurrency(client, current)
      if (generation !== loadGeneration) return
      const [subscriptionRecords, rateRecords, paymentRecords] = await Promise.all([
        client.collection('subscriptions').getFullList<SubscriptionRecord>({ sort: 'name' }),
        client.collection('currency_rates').getFullList<RateRecord>({ sort: 'code' }),
        client.collection('payments').getFullList<PaymentRecord>({ sort: '-paid_on' }),
      ])
      if (generation !== loadGeneration) return
      set({
        authUser: user,
        subscriptions: subscriptionRecords.map(toSubscription),
        rates: rateRecords.map(toCurrencyRate),
        payments: paymentRecords.map(toPayment),
        dataLoaded: true,
        error: null,
      })
    },

    retryLoad: async () => {
      set({ error: null })
      try {
        await get().loadData()
      } catch (error) {
        set({ error: errorMessage(error) })
      }
    },

    clearError: () => set({ error: null }),

    reportError: (message) => set({ error: message }),

    saveSettings: async (baseCurrency, desiredRates) => {
      const user = get().authUser
      if (!user) throw new Error('Brak zalogowanego użytkownika.')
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
      set({
        authUser: (client.authStore.record as AuthUser | null) ?? { ...user, base_currency: baseCurrency },
        subscriptions: currentSubscriptions,
        rates: latestRateRecords.map(toCurrencyRate),
        error: null,
      })
    },

    saveSubscription: async (input, id) => {
      const user = get().authUser
      if (!user) throw new Error('Brak zalogowanego użytkownika.')
      if (id) {
        await client.collection('subscriptions').update(id, toPayload(input))
      } else {
        await client.collection('subscriptions').create({ ...toPayload(input), user: user.id })
      }
      await get().loadData()
    },

    deleteSubscription: async (id) => {
      await client.collection('subscriptions').delete(id)
      await get().loadData()
    },

    markPaid: async (id) => {
      const user = get().authUser
      const item = get().subscriptions.find((subscription) => subscription.id === id)
      if (!user) throw new Error('Brak zalogowanego użytkownika.')
      if (!item) throw new Error('Nie znaleziono pozycji.')
      if (!isManualPaymentType(item.type)) {
        throw new Error('Subskrypcje są oznaczane jako zapłacone automatycznie w terminie.')
      }
      if (!item.next_payment) throw new Error('Pozycja nie ma daty następnej płatności.')
      const paidOn = todayIsoDate()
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
      batch.collection('subscriptions').update(id, { next_payment: isoDateToPb(nextPayment) })
      await batch.send()
      await get().loadData()
      return { nextPayment, skipped }
    },

    addPayment: async (input) => {
      const user = get().authUser
      if (!user) throw new Error('Brak zalogowanego użytkownika.')
      const item = get().subscriptions.find((subscription) => subscription.id === input.subscription)
      if (!item) throw new Error('Nie znaleziono pozycji płatności.')
      if (!isManualPaymentType(item.type)) {
        throw new Error('Płatności subskrypcji dodaje automatycznie cron; możesz edytować lub usunąć istniejące.')
      }
      await client.collection('payments').create({
        ...toPaymentPayload(input),
        user: user.id,
        subscription: item.id,
      })
      await get().loadData()
    },

    updatePayment: async (id, input) => {
      await client.collection('payments').update(id, toPaymentPayload(input))
      await get().loadData()
    },

    deletePayment: async (id) => {
      await client.collection('payments').delete(id)
      await get().loadData()
    },
  }))
}

const useAppStore = createAppStore(pb)

pb.authStore.onChange((_token, record) => {
  if (record) useAppStore.setState({ authUser: record as AuthUser })
}, true)

export { createAppStore, useAppStore }
