import assert from 'node:assert/strict'
import test from 'node:test'
import {
  needsPastDueDecision,
  normalizePaymentInput,
  normalizeSubscriptionInput,
  skipPastDue,
  type PaymentUpdateInput,
} from './operations.ts'
import type { SubscriptionInput } from './types.ts'

const subscription: SubscriptionInput = {
  name: ' Netflix ',
  amount: 50,
  currency: 'PLN',
  cycle_days: 365,
  anchor: 'dzień 5',
  next_payment: '2026-12-05',
  end_date: '',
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
  notes: ' Jednorazowy rabat ',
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
  assert.throws(() => normalizeSubscriptionInput({ ...subscription, end_date: '2026-02-30' }), /data zakończenia/)
  assert.throws(
    () => normalizeSubscriptionInput({ ...subscription, end_date: '2026-12-04' }),
    /nie może być wcześniejsza/,
  )
  assert.throws(() => normalizeSubscriptionInput({ ...subscription, lead_days: -2 }), /Wyprzedzenie/)
  assert.throws(() => normalizeSubscriptionInput({ ...subscription, lead_days: 3661 }), /Wyprzedzenie/)
})

test('subscription validation accepts calendar anchors and end_date on the last term', () => {
  const normalized = normalizeSubscriptionInput({
    ...subscription,
    anchor: 'miesiąc 4',
    next_payment: '2026-12-05',
    end_date: '2027-12-05',
  })
  assert.equal(normalized.anchor, 'miesiąc 4')
  assert.equal(normalized.cycle_days, 30)
  assert.equal(normalized.end_date, '2027-12-05')
})

test('subscription validation accepts -1 as the automatic lead days value', () => {
  assert.equal(normalizeSubscriptionInput({ ...subscription, lead_days: -1 }).lead_days, -1)
})

test('past due guard only asks when an active automatic subscription becomes overdue', () => {
  const today = '2026-12-18'
  const overdue = { type: 'subscription' as const, status: 'active' as const, next_payment: '2026-12-10' }
  assert.equal(needsPastDueDecision(null, overdue, today), true)
  assert.equal(needsPastDueDecision(null, { ...overdue, next_payment: '2026-12-20' }, today), false)
  assert.equal(needsPastDueDecision(null, { ...overdue, status: 'paused' as const }, today), false)
  assert.equal(needsPastDueDecision(null, { ...overdue, type: 'invoice' as const }, today), false)
  assert.equal(needsPastDueDecision(overdue, overdue, today), false)
  assert.equal(
    needsPastDueDecision({ ...overdue, type: 'invoice' }, overdue, today),
    true,
  )
  assert.equal(needsPastDueDecision({ ...overdue, status: 'paused' }, overdue, today), true)
  assert.equal(needsPastDueDecision(overdue, { ...overdue, next_payment: '2026-12-01' }, today), true)
})

test('skip policy moves an overdue next payment to the first future occurrence', () => {
  const input = normalizeSubscriptionInput({
    ...subscription,
    anchor: '',
    cycle_days: 30,
    next_payment: '2026-11-20',
  })
  assert.equal(skipPastDue(input, '2026-12-18').next_payment, '2026-12-20')
  const anchored = normalizeSubscriptionInput({
    ...subscription,
    anchor: 'dzień 5',
    next_payment: '2026-11-05',
  })
  assert.equal(skipPastDue(anchored, '2026-12-18').next_payment, '2027-01-05')
  const ended = normalizeSubscriptionInput({
    ...subscription,
    anchor: '',
    cycle_days: 30,
    next_payment: '2026-11-20',
    end_date: '2026-12-10',
  })
  assert.equal(skipPastDue(ended, '2026-12-18').next_payment, '')
})

test('payment validation trims the name and rejects invalid dates', () => {
  assert.deepEqual(normalizePaymentInput(payment), {
    ...payment,
    name: 'Faktura',
    notes: 'Jednorazowy rabat',
  })
  assert.throws(() => normalizePaymentInput({ ...payment, paid_on: '2026-02-30' }), /datę opłacenia/)
  assert.throws(() => normalizePaymentInput({ ...payment, scheduled_for: '' }), /datę terminu/)
  assert.throws(() => normalizePaymentInput({ ...payment, scheduled_for: 'nie-data' }), /datę terminu/)
  assert.throws(() => normalizePaymentInput({ ...payment, name: '   ' }), /Nazwa zdarzenia płatności/)
  assert.throws(() => normalizePaymentInput({ ...payment, notes: 'x'.repeat(2001) }), /Komentarz/)
})
