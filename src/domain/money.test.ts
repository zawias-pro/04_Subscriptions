import assert from 'node:assert/strict'
import test from 'node:test'
import {
  activeAnnualTotal,
  activeMonthlyTotal,
  annualCostInBase,
  convertToBase,
  formatMoney,
  missingRateCurrencies,
  monthlyCostInBase,
  rateFor,
  rebaseRates,
  roundRate,
  totalPaidInBase,
  usedCurrenciesWithoutRate,
} from './money.ts'
import type { CurrencyRate, Payment, Subscription } from './types.ts'

const rates: CurrencyRate[] = [
  { id: '1', user: 'u1', code: 'PLN', rate_to_base: 0.25 },
  { id: '2', user: 'u1', code: 'USD', rate_to_base: 0.9 },
]

const subscription = (overrides: Partial<Subscription> = {}): Subscription => ({
  id: 's1',
  user: 'u1',
  name: 'Test',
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

test('base currency always has rate 1', () => {
  assert.equal(rateFor('EUR', 'EUR', rates), 1)
  assert.equal(rateFor('PLN', 'EUR', rates), 0.25)
  assert.equal(rateFor('PLN', 'PLN', rates), 1)
  assert.equal(rateFor('USD', 'PLN', rates), 0.9)
})

test('missing rate yields null instead of a fake conversion', () => {
  assert.equal(rateFor('PLN', 'USD', []), null)
  assert.equal(convertToBase(10, 'PLN', 'USD', []), null)
  assert.equal(monthlyCostInBase(subscription({ currency: 'PLN', cycle_days: 30 }), 'USD', []), null)
})

test('total paid converts all subscription events to base currency and reports missing rates', () => {
  const payment = (id: string, amount: number, currency: string): Payment => ({
    id,
    user: 'u1',
    subscription: 's1',
    name: 'Test',
    amount,
    currency,
    paid_on: '2026-12-01',
    scheduled_for: '2026-12-01',
    notes: '',
  })
  const payments = [
    payment('p1', 10, 'PLN'),
    payment('p2', 4, 'EUR'),
    { ...payment('p3', 99, 'PLN'), subscription: 'other' },
  ]
  assert.equal(totalPaidInBase(payments, 's1', 'EUR', rates), 10 * 0.25 + 4)
  assert.equal(totalPaidInBase([payment('p4', 10, 'USD')], 's1', 'EUR', []), null)
  assert.equal(totalPaidInBase([], 's1', 'EUR', rates), 0)
})

test('monthly cost converts amount to base currency and normalises cycle to 30 days', () => {
  assert.equal(convertToBase(10, 'PLN', 'EUR', rates), 2.5)
  assert.equal(monthlyCostInBase(subscription({ amount: 40, currency: 'PLN', cycle_days: 30 }), 'EUR', rates), 10)
  assert.equal(monthlyCostInBase(subscription({ amount: 120, currency: 'EUR', cycle_days: 365 }), 'EUR', rates), (120 / 365) * 30)
})

test('monthly and annual cost follow the effective anchor cycle', () => {
  assert.equal(
    monthlyCostInBase(subscription({ amount: 100, cycle_days: 30, anchor: '+14 dni' }), 'EUR', rates),
    (100 / 14) * 30,
  )
  assert.equal(
    monthlyCostInBase(subscription({ amount: 100, cycle_days: 30, anchor: 'koniec kwartału' }), 'EUR', rates),
    (100 / 90) * 30,
  )
  assert.equal(annualCostInBase(subscription({ amount: 365, cycle_days: 365 }), 'EUR', rates), 365)
  assert.equal(annualCostInBase(subscription({ amount: 100, cycle_days: 30, anchor: '+14 dni' }), 'EUR', rates), (100 / 14) * 365)
})

test('active total skips inactive items and reports missing rates', () => {
  const items = [
    subscription({ id: 'a', amount: 30, currency: 'EUR', cycle_days: 30 }),
    subscription({ id: 'b', amount: 10, currency: 'PLN', cycle_days: 30 }),
    subscription({ id: 'c', amount: 100, currency: 'PLN', cycle_days: 30, status: 'paused' }),
    subscription({ id: 'd', amount: 60, currency: 'USD', cycle_days: 30 }),
  ]
  assert.equal(activeMonthlyTotal(items, 'EUR', rates), 30 + 2.5 + 54)
  assert.equal(activeAnnualTotal(items, 'EUR', rates), ((30 + 2.5 + 54) / 30) * 365)
  assert.deepEqual(missingRateCurrencies(items, 'EUR', rates.filter((item) => item.code !== 'PLN')), ['PLN'])
  const withCustom = [...items, subscription({ id: 'e', currency: 'CZK', status: 'active' })]
  assert.deepEqual(missingRateCurrencies(withCustom, 'EUR', rates), ['CZK'])
})

test('changing the base currency rebases rates instead of clearing them', () => {
  const eurRates: CurrencyRate[] = [
    { id: '1', user: 'u1', code: 'PLN', rate_to_base: 1 / 4.4089 },
    { id: '2', user: 'u1', code: 'USD', rate_to_base: 4.017 / 4.4089 },
    { id: '3', user: 'u1', code: 'CZK', rate_to_base: 0.1807 / 4.4089 },
  ]
  const rebased = rebaseRates(eurRates, 'EUR', 'PLN')
  assert.ok(rebased)
  const byCode = Object.fromEntries(rebased.map((item) => [item.code, item.rate_to_base]))
  assert.equal(Object.keys(byCode).length, 3)
  assert.ok(Math.abs(byCode.EUR - 4.4089) < 1e-9)
  assert.ok(Math.abs(byCode.USD - 4.017) < 1e-9)
  assert.ok(Math.abs(byCode.CZK - 0.1807) < 1e-9)
  assert.equal(byCode.PLN, undefined)
})

test('rebase refuses when the new base has no rate and rates exist', () => {
  assert.equal(rebaseRates(rates.filter((item) => item.code !== 'PLN'), 'EUR', 'PLN'), null)
  assert.deepEqual(rebaseRates([], 'EUR', 'PLN'), [])
})

test('used currencies without a rate are reported with the positions that use them', () => {
  const items = [
    subscription({ id: 'a', name: 'Czynsz', currency: 'PLN', status: 'active' }),
    subscription({ id: 'b', name: 'Internet', currency: 'PLN', status: 'paused' }),
    subscription({ id: 'c', name: 'Xbox', currency: 'CZK', status: 'disabled' }),
    subscription({ id: 'd', name: 'Netflix', currency: 'EUR', status: 'active' }),
  ]
  assert.deepEqual(usedCurrenciesWithoutRate(items, 'EUR', ['USD']), [
    { code: 'PLN', names: ['Czynsz', 'Internet'] },
    { code: 'CZK', names: ['Xbox'] },
  ])
  assert.deepEqual(usedCurrenciesWithoutRate(items, 'EUR', ['PLN', 'CZK']), [])
})

test('money formatting always groups thousands consistently', () => {
  const monthly = formatMoney(4760.78, 'PLN')
  const annual = formatMoney(57922.88, 'PLN')
  assert.equal(monthly.replace(/\u00a0/g, ' '), '4 760,78 zł')
  assert.equal(annual.replace(/\u00a0/g, ' '), '57 922,88 zł')
  assert.equal(formatMoney(1234.5, '??').replace(/\u00a0/g, ' '), '1 234,50 ??')
})

test('rates are rounded to four decimal places', () => {
  assert.equal(roundRate(0.123456), 0.1235)
  assert.equal(roundRate(4.01701), 4.017)
  const rebased = rebaseRates(
    [
      { id: '1', user: 'u', code: 'PLN', rate_to_base: 0.25 },
      { id: '2', user: 'u', code: 'CZK', rate_to_base: 0.03333 },
    ],
    'EUR',
    'PLN',
  )
  assert.deepEqual(rebased, [
    { code: 'CZK', rate_to_base: 0.1333 },
    { code: 'EUR', rate_to_base: 4 },
  ])
  assert.throws(
    () =>
      rebaseRates(
        [
          { id: '1', user: 'u', code: 'USD', rate_to_base: 1 },
          { id: '2', user: 'u', code: 'VND', rate_to_base: 0.00004 },
        ],
        'EUR',
        'USD',
      ),
    /zaokrągla się do zera/,
  )
})
