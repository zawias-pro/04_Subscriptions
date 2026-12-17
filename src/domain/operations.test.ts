import assert from 'node:assert/strict'
import test from 'node:test'
import { normalizePaymentInput, normalizeSubscriptionInput, type PaymentUpdateInput } from './operations.ts'
import type { SubscriptionInput } from './types.ts'

const subscription: SubscriptionInput = {
  name: ' Netflix ',
  amount: 50,
  currency: 'PLN',
  cycle_days: 365,
  anchor: 'dzień 5',
  next_payment: '2026-12-05',
  status: 'active',
  type: 'subscription',
  notes: ' notatka ',
  lead_days: 7,
  estimated: false,
}

const payment: PaymentUpdateInput = {
  name: ' Faktura ',
  amount: 120,
  currency: 'PLN',
  paid_on: '2026-12-17',
  scheduled_for: '2026-12-31',
}

test('subscription validation trims fields and normalizes cycle to the anchor', () => {
  const normalized = normalizeSubscriptionInput(subscription)
  assert.equal(normalized.name, 'Netflix')
  assert.equal(normalized.notes, 'notatka')
  assert.equal(normalized.cycle_days, 30)
})

test('subscription validation rejects invalid anchors, dates and amounts', () => {
  assert.throws(() => normalizeSubscriptionInput({ ...subscription, anchor: 'co miesiąc' }), /Nieznana kotwica/)
  assert.throws(() => normalizeSubscriptionInput({ ...subscription, next_payment: '2026-12-06' }), /kotwicą/)
  assert.throws(() => normalizeSubscriptionInput({ ...subscription, amount: 0 }), /co najmniej 0,01/)
  assert.throws(() => normalizeSubscriptionInput({ ...subscription, currency: 'pln' }), /kod waluty/)
  assert.throws(() => normalizeSubscriptionInput({ ...subscription, next_payment: '2026-02-30' }), /Niepoprawna data/)
})

test('payment validation trims the name and rejects invalid dates', () => {
  assert.deepEqual(normalizePaymentInput(payment), { ...payment, name: 'Faktura' })
  assert.throws(() => normalizePaymentInput({ ...payment, paid_on: '2026-02-30' }), /datę opłacenia/)
  assert.throws(() => normalizePaymentInput({ ...payment, scheduled_for: '' }), /datę terminu/)
  assert.throws(() => normalizePaymentInput({ ...payment, scheduled_for: 'nie-data' }), /datę terminu/)
  assert.throws(() => normalizePaymentInput({ ...payment, name: '   ' }), /Nazwa płatności/)
})
