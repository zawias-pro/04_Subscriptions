import assert from 'node:assert/strict'
import test from 'node:test'
import type PocketBase from 'pocketbase'
import { createAppStore } from './appStore.ts'
import { advanceDate, todayIsoDate } from '../domain/schedule.ts'
import type { AuthUser, RateRecord, SubscriptionRecord } from '../lib/records.ts'

type BatchCall = {
  collection: string
  action: 'create' | 'update' | 'delete'
  id?: string
  data?: Record<string, unknown>
}

type FakeOptions = {
  user: AuthUser
  subscriptions?: Partial<SubscriptionRecord>[]
  rates?: Partial<RateRecord>[]
  delayList?: boolean
  failBatch?: boolean
}

const subscriptionRecord = (overrides: Partial<SubscriptionRecord> = {}): SubscriptionRecord =>
  ({
    id: 'sub1',
    collectionId: 'subscriptions_c1',
    collectionName: 'subscriptions',
    created: '',
    updated: '',
    user: 'u1',
    name: 'Netflix',
    amount: 100,
    currency: 'EUR',
    cycle_days: 30,
    anchor: '',
    next_payment: `${todayIsoDate()} 00:00:00.000Z`,
    end_date: '',
    status: 'active',
    type: 'subscription',
    notes: '',
    lead_days: 7,
    estimated: false,
    ...overrides,
  }) as SubscriptionRecord

const makeFake = (options: FakeOptions) => {
  const batchCalls: BatchCall[] = []
  let directWrites = 0
  let batchSends = 0
  const subscriptions = (options.subscriptions ?? []).map((record) => ({ ...record }))
  const rates = (options.rates ?? []).map((record) => ({ ...record }))
  const payments: Array<Record<string, unknown>> = []
  let paymentSeq = 0
  let resolveList: ((value: unknown[]) => void) | null = null
  const delayed = options.delayList
    ? new Promise<unknown[]>((resolve) => {
        resolveList = resolve
      })
    : null

  const authStore = {
    record: options.user,
    token: 'token',
    isValid: true,
    save: (token: string, record: unknown) => {
      authStore.token = token
      authStore.record = record as AuthUser
    },
    clear: () => {
      authStore.token = ''
      authStore.record = null as unknown as AuthUser
    },
  }

  const batch = () => ({
    collection: (collection: string) => ({
      create: (data: Record<string, unknown>) => {
        batchCalls.push({ collection, action: 'create', data })
      },
      update: (id: string, data: Record<string, unknown>) => {
        batchCalls.push({ collection, action: 'update', id, data })
      },
      delete: (id: string) => {
        batchCalls.push({ collection, action: 'delete', id })
      },
    }),
    send: async () => {
      batchSends += 1
      if (options.failBatch) throw new Error('batch failed')
      for (const call of batchCalls) {
        if (call.collection === 'payments' && call.action === 'create') {
          payments.push({
            id: `pay-${++paymentSeq}`,
            collectionId: 'payments_coll_1',
            collectionName: 'payments',
            ...call.data,
          })
        }
        if (call.collection === 'subscriptions' && call.action === 'update' && call.data) {
          const record = subscriptions.find((item) => item.id === call.id)
          if (record) Object.assign(record, call.data)
        }
        if (call.collection === 'currency_rates') {
          if (call.action === 'create' && call.data) {
            rates.push({ id: `rate-${rates.length + 1}`, ...call.data })
          }
          if (call.action === 'update' && call.data) {
            const record = rates.find((item) => item.id === call.id)
            if (record) Object.assign(record, call.data)
          }
          if (call.action === 'delete') {
            const index = rates.findIndex((item) => item.id === call.id)
            if (index >= 0) rates.splice(index, 1)
          }
        }
        if (call.collection === 'users' && call.action === 'update' && call.data) {
          authStore.record = { ...authStore.record, ...call.data } as AuthUser
        }
      }
      return []
    },
  })

  const client = {
    authStore,
    createBatch: batch,
    collection: (name: string) => ({
      getFullList: async () => {
        if (delayed) {
          if (name === 'subscriptions') return delayed
          return []
        }
        if (name === 'subscriptions') return subscriptions
        if (name === 'currency_rates') return rates
        if (name === 'payments') return payments
        return []
      },
      create: async (data: Record<string, unknown>) => {
        directWrites += 1
        if (name === 'payments') {
          const record = { id: `pay-${++paymentSeq}`, ...data }
          payments.push(record)
          return record
        }
        return {}
      },
      update: async (id: string, data: Record<string, unknown>) => {
        directWrites += 1
        if (name === 'payments') {
          const record = payments.find((item) => item.id === id)
          if (!record) throw new Error('Payment not found')
          Object.assign(record, data)
          return record
        }
        return {}
      },
      delete: async (id: string) => {
        directWrites += 1
        if (name === 'payments') {
          const index = payments.findIndex((item) => item.id === id)
          if (index < 0) throw new Error('Payment not found')
          payments.splice(index, 1)
        }
      },
      authRefresh: async () => ({ record: authStore.record, token: authStore.token }),
    }),
  } as unknown as PocketBase

  return {
    client,
    authStore,
    batchCalls,
    get directWrites() {
      return directWrites
    },
    get batchSends() {
      return batchSends
    },
    resolveList: (value: unknown[]) => resolveList?.(value),
  }
}

const user: AuthUser = {
  id: 'u1',
  collectionId: '_pb_users_auth_',
  collectionName: 'users',
  created: '',
  updated: '',
  email: 'test@example.com',
  base_currency: 'EUR',
} as AuthUser

test('markPaid creates the payment and moves the next date in one batch', async () => {
  const today = todayIsoDate()
  const expectedNext = advanceDate(today, 30, '')
  const fake = makeFake({
    user,
    subscriptions: [subscriptionRecord({ type: 'invoice', next_payment: `${today} 00:00:00.000Z` })],
  })
  const store = createAppStore(fake.client)
  await store.getState().loadData()

  const result = await store.getState().markPaid('sub1')

  assert.deepEqual(result, { nextPayment: expectedNext, skipped: 0 })
  assert.equal(fake.batchSends, 1)
  assert.equal(fake.directWrites, 0)
  assert.equal(fake.batchCalls.length, 2)
  assert.deepEqual(fake.batchCalls[0], {
    collection: 'payments',
    action: 'create',
    data: {
      user: 'u1',
      subscription: 'sub1',
      name: 'Netflix',
      amount: 100,
      currency: 'EUR',
      paid_on: `${today} 00:00:00.000Z`,
      scheduled_for: `${today} 00:00:00.000Z`,
      notes: '',
    },
  })
  assert.deepEqual(fake.batchCalls[1], {
    collection: 'subscriptions',
    action: 'update',
    id: 'sub1',
    data: { next_payment: `${expectedNext} 00:00:00.000Z` },
  })
})

test('markPaid clears the next date when the next term would pass end_date', async () => {
  const today = todayIsoDate()
  const fake = makeFake({
    user,
    subscriptions: [
      subscriptionRecord({
        type: 'invoice',
        next_payment: `${today} 00:00:00.000Z`,
        end_date: `${today} 00:00:00.000Z`,
      }),
    ],
  })
  const store = createAppStore(fake.client)
  await store.getState().loadData()

  const result = await store.getState().markPaid('sub1')

  assert.deepEqual(result, { nextPayment: '', skipped: 0 })
  assert.deepEqual(fake.batchCalls[1], {
    collection: 'subscriptions',
    action: 'update',
    id: 'sub1',
    data: { next_payment: '' },
  })
})

test('markPaid leaves state untouched when the batch fails', async () => {
  const fake = makeFake({
    user,
    subscriptions: [subscriptionRecord({ type: 'invoice', next_payment: `${todayIsoDate()} 00:00:00.000Z` })],
    failBatch: true,
  })
  const store = createAppStore(fake.client)
  await store.getState().loadData()
  const before = store.getState().subscriptions[0].next_payment

  await assert.rejects(() => store.getState().markPaid('sub1'), /batch failed/)
  assert.equal(store.getState().subscriptions[0].next_payment, before)
  assert.equal(fake.directWrites, 0)
})

test('loadData does not auto-pay; the server cron owns automatic settlement', async () => {
  const today = todayIsoDate()
  const fake = makeFake({ user, subscriptions: [subscriptionRecord({ next_payment: `${today} 00:00:00.000Z` })] })
  const store = createAppStore(fake.client)

  await store.getState().loadData()

  assert.equal(fake.batchSends, 0)
  assert.equal(fake.directWrites, 0)
  assert.equal(store.getState().subscriptions[0].next_payment, today)
  assert.equal(store.getState().payments.length, 0)
})

test('manual payments wait for a person and automatic subscriptions reject the manual button', async () => {
  const today = todayIsoDate()
  const manualFake = makeFake({ user, subscriptions: [subscriptionRecord({ type: 'invoice' })] })
  const manualStore = createAppStore(manualFake.client)
  await manualStore.getState().loadData()
  assert.equal(manualFake.batchSends, 0)
  assert.equal(manualStore.getState().subscriptions[0].next_payment, today)

  const automaticFake = makeFake({
    user,
    subscriptions: [subscriptionRecord({ next_payment: `${advanceDate(today, 1, '')} 00:00:00.000Z` })],
  })
  const automaticStore = createAppStore(automaticFake.client)
  await automaticStore.getState().loadData()
  await assert.rejects(() => automaticStore.getState().markPaid('sub1'), /automatycznie/)
  assert.equal(automaticFake.batchSends, 0)
})

test('saveSettings writes rates, deletions and base currency in one batch', async () => {
  const fake = makeFake({
    user,
    rates: [
      { id: 'r-pln', user: 'u1', code: 'PLN', rate_to_base: 0.25 },
      { id: 'r-usd', user: 'u1', code: 'USD', rate_to_base: 0.9 },
    ],
  })
  const store = createAppStore(fake.client)

  await store.getState().saveSettings('PLN', [
    { code: 'EUR', rate_to_base: 4 },
    { code: 'USD', rate_to_base: 3.6 },
  ])

  assert.equal(fake.batchSends, 1)
  assert.equal(fake.directWrites, 0)
  assert.deepEqual(fake.batchCalls, [
    { collection: 'users', action: 'update', id: 'u1', data: { base_currency: 'PLN' } },
    { collection: 'currency_rates', action: 'create', data: { user: 'u1', code: 'EUR', rate_to_base: 4 } },
    { collection: 'currency_rates', action: 'update', id: 'r-usd', data: { rate_to_base: 3.6 } },
    { collection: 'currency_rates', action: 'delete', id: 'r-pln' },
  ])
  assert.equal(store.getState().authUser?.base_currency, 'PLN')
})

test('saveSettings checks used currencies against fresh server data', async () => {
  const fake = makeFake({
    user,
    subscriptions: [subscriptionRecord({ currency: 'CZK' })],
    rates: [{ id: 'r-czk', user: 'u1', code: 'CZK', rate_to_base: 0.04 }],
  })
  const store = createAppStore(fake.client)

  await assert.rejects(
    () => store.getState().saveSettings('EUR', []),
    /Nie można usunąć kursu dla waluty używanej w płatnościach: CZK/,
  )
  assert.equal(fake.batchSends, 0)
  assert.equal(fake.directWrites, 0)
})

test('addPayment records a manual event and rejects automatic subscriptions', async () => {
  const fake = makeFake({
    user,
    subscriptions: [
      subscriptionRecord({ id: 'sub-manual', name: 'Faktura', type: 'invoice', next_payment: '2026-12-20 00:00:00.000Z' }),
      subscriptionRecord({ id: 'sub-auto', name: 'Netflix' }),
    ],
  })
  const store = createAppStore(fake.client)
  await store.getState().loadData()

  await store.getState().addPayment({
    subscription: 'sub-manual',
    name: 'Faktura',
    amount: 120,
    currency: 'EUR',
    paid_on: '2026-12-16',
    scheduled_for: '2026-12-20',
    notes: 'Pierwszy komentarz',
  })

  assert.equal(store.getState().payments.length, 1)
  const added = store.getState().payments[0]
  assert.equal(added.user, 'u1')
  assert.equal(added.subscription, 'sub-manual')
  assert.equal(added.name, 'Faktura')
  assert.equal(added.amount, 120)
  assert.equal(added.currency, 'EUR')
  assert.equal(added.paid_on, '2026-12-16')
  assert.equal(added.scheduled_for, '2026-12-20')
  assert.equal(added.notes, 'Pierwszy komentarz')

  await assert.rejects(
    () =>
      store.getState().addPayment({
        subscription: 'sub-auto',
        name: 'Netflix',
        amount: 100,
        currency: 'EUR',
        paid_on: '2026-12-16',
        scheduled_for: '2026-12-16',
        notes: '',
      }),
    /automatycznie/,
  )
  await assert.rejects(
    () =>
      store.getState().addPayment({
        subscription: 'sub-manual',
        name: 'Faktura',
        amount: 120,
        currency: 'EUR',
        paid_on: 'nie-data',
        scheduled_for: '',
        notes: '',
      }),
    /datę opłacenia/,
  )
  assert.equal(store.getState().payments.length, 1)
})

test('updatePayment edits an event and deletePayment removes it', async () => {
  const fake = makeFake({
    user,
    subscriptions: [
      subscriptionRecord({
        id: 'sub-manual',
        name: 'Firma',
        type: 'annual_fee',
        next_payment: '2026-12-20 00:00:00.000Z',
      }),
    ],
  })
  const store = createAppStore(fake.client)
  await store.getState().loadData()
  await store.getState().addPayment({
    subscription: 'sub-manual',
    name: 'Firma',
    amount: 200,
    currency: 'EUR',
    paid_on: '2026-12-16',
    scheduled_for: '2026-12-20',
    notes: '',
  })
  const id = store.getState().payments[0].id

  await store.getState().updatePayment(id, {
    name: 'Firma (korekta)',
    amount: 210,
    currency: 'PLN',
    paid_on: '2026-12-17',
    scheduled_for: '2026-12-21',
    notes: 'Korekta kwoty',
  })

  assert.equal(store.getState().payments.length, 1)
  const updated = store.getState().payments[0]
  assert.equal(updated.name, 'Firma (korekta)')
  assert.equal(updated.amount, 210)
  assert.equal(updated.currency, 'PLN')
  assert.equal(updated.paid_on, '2026-12-17')
  assert.equal(updated.scheduled_for, '2026-12-21')
  assert.equal(updated.notes, 'Korekta kwoty')
  assert.equal(updated.subscription, 'sub-manual')

  await store.getState().deletePayment(id)
  assert.equal(store.getState().payments.length, 0)
})

test('logout discards a stale in-flight loadData response', async () => {
  const fake = makeFake({
    user,
    subscriptions: [subscriptionRecord()],
    delayList: true,
  })
  const store = createAppStore(fake.client)

  const loading = store.getState().loadData()
  store.getState().logout()
  fake.resolveList([subscriptionRecord()])
  await loading

  assert.equal(store.getState().authUser, null)
  assert.equal(store.getState().dataLoaded, false)
  assert.deepEqual(store.getState().subscriptions, [])
})
