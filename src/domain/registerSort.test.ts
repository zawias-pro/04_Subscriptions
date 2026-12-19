import assert from 'node:assert/strict'
import test from 'node:test'
import { parseRegisterSort, sortRegister } from './registerSort.ts'
import type { CurrencyRate, Payment, Subscription } from './types.ts'

const rates: CurrencyRate[] = [
  { id: 'r1', user: 'u1', code: 'PLN', rate_to_base: 0.25 },
  { id: 'r2', user: 'u1', code: 'EUR', rate_to_base: 1 },
]

const subscription = (id: string, overrides: Partial<Subscription> = {}): Subscription => ({
  id,
  user: 'u1',
  name: id,
  amount: 10,
  currency: 'EUR',
  cycle_days: 30,
  anchor: '',
  next_payment: '2026-12-20',
  end_date: '',
  status: 'active',
  type: 'subscription',
  notes: '',
  lead_days: 7,
  estimated: false,
  ...overrides,
})

const ids = (items: Subscription[]): string[] => items.map((item) => item.id)

test('register sorts by name and amount in the base currency with missing rates last', () => {
  const items = [
    subscription('C', { amount: 40, name: 'Cena' }),
    subscription('A', { amount: 100, currency: 'PLN', name: 'Alfa' }),
    subscription('D', { amount: 99, currency: 'USD', name: 'Dolar' }),
    subscription('B', { amount: 20, name: 'Beta' }),
  ]

  assert.deepEqual(ids(sortRegister(items, { key: 'name', direction: 'asc' }, 'EUR', rates)), ['A', 'B', 'C', 'D'])
  assert.deepEqual(ids(sortRegister(items, { key: 'name', direction: 'desc' }, 'EUR', rates)), ['D', 'C', 'B', 'A'])
  assert.deepEqual(ids(sortRegister(items, { key: 'amount', direction: 'asc' }, 'EUR', rates)), ['B', 'A', 'C', 'D'])
  assert.deepEqual(ids(sortRegister(items, { key: 'amount', direction: 'desc' }, 'EUR', rates)), ['C', 'A', 'B', 'D'])
})

test('register sorts nullable next payments with empty values last in both directions', () => {
  const items = [
    subscription('later', { next_payment: '2027-01-10' }),
    subscription('none', { next_payment: '' }),
    subscription('sooner', { next_payment: '2026-12-20' }),
  ]

  assert.deepEqual(ids(sortRegister(items, { key: 'next_payment', direction: 'asc' }, 'EUR', rates)), [
    'sooner',
    'later',
    'none',
  ])
  assert.deepEqual(ids(sortRegister(items, { key: 'next_payment', direction: 'desc' }, 'EUR', rates)), [
    'later',
    'sooner',
    'none',
  ])
})

test('register sorts by effective cycle, status label and type label', () => {
  const items = [
    subscription('a', { cycle_days: 30, status: 'active', type: 'invoice' }),
    subscription('b', { cycle_days: 365, status: 'disabled', type: 'annual_fee' }),
    subscription('c', { cycle_days: 10, status: 'paused', type: 'subscription' }),
  ]

  assert.deepEqual(ids(sortRegister(items, { key: 'cycle', direction: 'asc' }, 'EUR', rates)), ['c', 'a', 'b'])
  assert.deepEqual(ids(sortRegister(items, { key: 'cycle', direction: 'desc' }, 'EUR', rates)), ['b', 'a', 'c'])
  assert.deepEqual(ids(sortRegister(items, { key: 'status', direction: 'asc' }, 'EUR', rates)), ['a', 'c', 'b'])
  assert.deepEqual(ids(sortRegister(items, { key: 'status', direction: 'desc' }, 'EUR', rates)), ['b', 'c', 'a'])
  assert.deepEqual(ids(sortRegister(items, { key: 'type', direction: 'asc' }, 'EUR', rates)), ['a', 'b', 'c'])
  assert.deepEqual(ids(sortRegister(items, { key: 'type', direction: 'desc' }, 'EUR', rates)), ['c', 'b', 'a'])
})

test('register sorts by total paid and remembers a valid stored sort', () => {
  const items = [subscription('a'), subscription('b'), subscription('c')]
  const payment = (subscriptionId: string, amount: number, currency = 'EUR'): Payment => ({
    id: `${subscriptionId}-${amount}`,
    user: 'u1',
    subscription: subscriptionId,
    name: subscriptionId,
    amount,
    currency,
    paid_on: '2026-12-01',
    scheduled_for: '2026-12-01',
    notes: '',
  })
  const payments = [
    payment('a', 50),
    payment('b', 20, 'PLN'),
    payment('c', 90),
    payment('c', 10),
  ]

  assert.deepEqual(ids(sortRegister(items, { key: 'total', direction: 'asc' }, 'EUR', rates, payments)), ['b', 'a', 'c'])
  assert.deepEqual(ids(sortRegister(items, { key: 'total', direction: 'desc' }, 'EUR', rates, payments)), ['c', 'a', 'b'])
  assert.deepEqual(parseRegisterSort(JSON.stringify({ key: 'total', direction: 'desc' })), {
    key: 'total',
    direction: 'desc',
  })
  assert.deepEqual(parseRegisterSort('{"key":"nope","direction":"asc"}'), { key: 'name', direction: 'asc' })
  assert.deepEqual(parseRegisterSort('not-json'), { key: 'name', direction: 'asc' })
})
