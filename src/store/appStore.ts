import { create } from 'zustand'
import {
  DEFAULT_BASE_CURRENCY,
  isCurrencyCode,
  type Currency,
  type CurrencyRate,
  type Payment,
  type Subscription,
  type SubscriptionInput,
} from '../domain/types.ts'
import { advanceDate, todayIsoDate } from '../domain/schedule.ts'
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
  clearError: () => void
  reportError: (message: string) => void
  saveSettings: (baseCurrency: Currency, rates: Array<{ code: Currency; rate_to_base: number }>) => Promise<void>
  saveSubscription: (input: SubscriptionInput, id?: string) => Promise<void>
  deleteSubscription: (id: string) => Promise<void>
  markPaid: (id: string) => Promise<void>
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

const normalizeBaseCurrency = async (user: AuthUser): Promise<AuthUser> => {
  if (user.base_currency) {
    if (!isCurrencyCode(user.base_currency)) {
      throw new Error(`Niepoprawna waluta bazowa konta: „${user.base_currency}”.`)
    }
    return user
  }
  await pb.collection('users').update(user.id, { base_currency: DEFAULT_BASE_CURRENCY })
  await pb.collection('users').authRefresh()
  return pb.authStore.record as AuthUser
}

const useAppStore = create<AppState>((set, get) => ({
  authUser: pb.authStore.record as AuthUser | null,
  isAuthChecked: false,
  subscriptions: [],
  rates: [],
  payments: [],
  dataLoaded: false,
  error: null,

  initialize: async () => {
    if (!pb.authStore.record) {
      set({ isAuthChecked: true, authUser: null })
      return
    }
    try {
      await pb.collection('users').authRefresh()
    } catch (error) {
      const status = errorStatus(error)
      if (status !== null && status >= 400 && status < 500) {
        pb.authStore.clear()
      } else {
        set({ error: errorMessage(error) })
      }
    }
    const user = pb.authStore.record as AuthUser | null
    set({ isAuthChecked: true, authUser: user })
    if (user && pb.authStore.isValid) {
      try {
        await get().loadData()
      } catch (error) {
        set({ error: errorMessage(error) })
      }
    }
  },

  login: async (email, password) => {
    set({ error: null })
    const auth = await pb.collection('users').authWithPassword<AuthUser>(email, password)
    set({ authUser: auth.record })
    await get().loadData()
  },

  logout: () => {
    pb.authStore.clear()
    set({ authUser: null, subscriptions: [], rates: [], payments: [], dataLoaded: false, error: null })
  },

  loadData: async () => {
    const current = get().authUser ?? (pb.authStore.record as AuthUser | null)
    if (!current) throw new Error('Brak zalogowanego użytkownika.')
    const user = await normalizeBaseCurrency(current)
    const [subscriptionRecords, rateRecords, paymentRecords] = await Promise.all([
      pb.collection('subscriptions').getFullList<SubscriptionRecord>({ sort: 'name' }),
      pb.collection('currency_rates').getFullList<RateRecord>({ sort: 'code' }),
      pb.collection('payments').getFullList<PaymentRecord>({ sort: '-paid_on' }),
    ])
    set({
      authUser: user,
      subscriptions: subscriptionRecords.map(toSubscription),
      rates: rateRecords.map(toCurrencyRate),
      payments: paymentRecords.map(toPayment),
      dataLoaded: true,
      error: null,
    })
  },

  clearError: () => set({ error: null }),

  reportError: (message) => set({ error: message }),

  saveSettings: async (baseCurrency, desiredRates) => {
    const user = get().authUser
    if (!user) throw new Error('Brak zalogowanego użytkownika.')
    if (!isCurrencyCode(baseCurrency)) throw new Error('Niepoprawny kod waluty bazowej.')
    const currentRates = get().rates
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
    const missing = usedCurrenciesWithoutRate(get().subscriptions, baseCurrency, [...wanted.keys()])
    if (missing.length > 0) {
      const details = missing.map((item) => `${item.code} (${item.names.join(', ')})`).join('; ')
      throw new Error(`Nie można usunąć kursu dla waluty używanej w pozycjach: ${details}.`)
    }
    const existing = new Map(currentRates.map((rate) => [rate.code, rate]))
    await Promise.all(
      currentRates
        .filter((rate) => !wanted.has(rate.code))
        .map((rate) => pb.collection('currency_rates').delete(rate.id)),
    )
    for (const [code, rate] of wanted) {
      const current = existing.get(code)
      if (current) {
        await pb.collection('currency_rates').update(current.id, { rate_to_base: rate })
      } else {
        await pb.collection('currency_rates').create({ user: user.id, code, rate_to_base: rate })
      }
    }
    if ((user.base_currency ?? DEFAULT_BASE_CURRENCY) !== baseCurrency) {
      await pb.collection('users').update(user.id, { base_currency: baseCurrency })
      await pb.collection('users').authRefresh()
    }
    const rateRecords = await pb.collection('currency_rates').getFullList<RateRecord>({ sort: 'code' })
    set({
      authUser: (pb.authStore.record as AuthUser) ?? user,
      rates: rateRecords.map(toCurrencyRate),
      error: null,
    })
  },

  saveSubscription: async (input, id) => {
    const user = get().authUser
    if (!user) throw new Error('Brak zalogowanego użytkownika.')
    if (id) {
      await pb.collection('subscriptions').update(id, toPayload(input))
    } else {
      await pb.collection('subscriptions').create({ ...toPayload(input), user: user.id })
    }
    await get().loadData()
  },

  deleteSubscription: async (id) => {
    await pb.collection('subscriptions').delete(id)
    await get().loadData()
  },

  markPaid: async (id) => {
    const user = get().authUser
    const item = get().subscriptions.find((subscription) => subscription.id === id)
    if (!user) throw new Error('Brak zalogowanego użytkownika.')
    if (!item) throw new Error('Nie znaleziono pozycji.')
    if (!item.next_payment) throw new Error('Pozycja nie ma daty następnej płatności.')
    const next = advanceDate(item.next_payment, item.cycle_days, item.anchor)
    await pb.collection('payments').create({
      user: user.id,
      name: item.name,
      amount: item.amount,
      currency: item.currency,
      paid_on: isoDateToPb(todayIsoDate()),
      scheduled_for: isoDateToPb(item.next_payment),
    })
    await pb.collection('subscriptions').update(id, { next_payment: isoDateToPb(next) })
    await get().loadData()
  },
}))

pb.authStore.onChange((_token, record) => {
  if (record) useAppStore.setState({ authUser: record as AuthUser })
}, true)

export { useAppStore }
