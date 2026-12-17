import { create } from 'zustand'
import type PocketBase from 'pocketbase'
import type {
  ApiToken,
  Currency,
  CurrencyRate,
  Payment,
  PaymentInput,
  Subscription,
  SubscriptionInput,
} from '../domain/types.ts'
import {
  addPaymentOperation,
  deletePaymentOperation,
  deleteSubscriptionOperation,
  markPaidOperation,
  normalizeBaseCurrency,
  saveSettingsOperation,
  saveSubscriptionOperation,
  updatePaymentOperation,
  type PastDuePolicy,
  type PaidResult,
} from '../domain/operations.ts'
import { pb } from '../lib/pocketbase.ts'
import { createApiToken, deleteApiToken, listApiTokens } from '../lib/tokens.ts'
import {
  errorMessage,
  errorStatus,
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
  apiTokens: ApiToken[]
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
  saveSubscription: (input: SubscriptionInput, id?: string, pastDuePolicy?: PastDuePolicy) => Promise<void>
  deleteSubscription: (id: string) => Promise<void>
  markPaid: (id: string) => Promise<PaidResult>
  addPayment: (input: PaymentInput) => Promise<void>
  updatePayment: (id: string, input: Omit<PaymentInput, 'subscription'>) => Promise<void>
  deletePayment: (id: string) => Promise<void>
  loadApiTokens: () => Promise<void>
  createApiToken: (name: string) => Promise<string>
  deleteApiToken: (id: string) => Promise<void>
}

const createAppStore = (client: PocketBase) => {
  let loadGeneration = 0

  return create<AppState>((set, get) => ({
    authUser: client.authStore.record as AuthUser | null,
    isAuthChecked: false,
    subscriptions: [],
    rates: [],
    payments: [],
    apiTokens: [],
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
      set({
        authUser: null,
        subscriptions: [],
        rates: [],
        payments: [],
        apiTokens: [],
        dataLoaded: false,
        error: null,
      })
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
      const result = await saveSettingsOperation(client, user, baseCurrency, desiredRates)
      set({
        authUser: result.authUser,
        subscriptions: result.subscriptions,
        rates: result.rates,
        error: null,
      })
    },

    saveSubscription: async (input, id, pastDuePolicy) => {
      const user = get().authUser
      if (!user) throw new Error('Brak zalogowanego użytkownika.')
      await saveSubscriptionOperation(client, user, input, id, pastDuePolicy)
      await get().loadData()
    },

    deleteSubscription: async (id) => {
      await deleteSubscriptionOperation(client, id)
      await get().loadData()
    },

    markPaid: async (id) => {
      const user = get().authUser
      const item = get().subscriptions.find((subscription) => subscription.id === id)
      if (!user) throw new Error('Brak zalogowanego użytkownika.')
      if (!item) throw new Error('Nie znaleziono pozycji.')
      const result = await markPaidOperation(client, user, item)
      await get().loadData()
      return result
    },

    addPayment: async (input) => {
      const user = get().authUser
      if (!user) throw new Error('Brak zalogowanego użytkownika.')
      const item = get().subscriptions.find((subscription) => subscription.id === input.subscription)
      if (!item) throw new Error('Nie znaleziono pozycji płatności.')
      await addPaymentOperation(client, user, item, {
        name: input.name,
        amount: input.amount,
        currency: input.currency,
        paid_on: input.paid_on,
        scheduled_for: input.scheduled_for,
      })
      await get().loadData()
    },

    updatePayment: async (id, input) => {
      await updatePaymentOperation(client, id, input)
      await get().loadData()
    },

    deletePayment: async (id) => {
      await deletePaymentOperation(client, id)
      await get().loadData()
    },

    loadApiTokens: async () => {
      set({ apiTokens: await listApiTokens(client) })
    },

    createApiToken: async (name) => {
      const created = await createApiToken(client, name)
      await get().loadApiTokens()
      return created.token
    },

    deleteApiToken: async (id) => {
      await deleteApiToken(client, id)
      await get().loadApiTokens()
    },
  }))
}

const useAppStore = createAppStore(pb)

pb.authStore.onChange((_token, record) => {
  if (record) useAppStore.setState({ authUser: record as AuthUser })
}, true)

export { createAppStore, useAppStore }
