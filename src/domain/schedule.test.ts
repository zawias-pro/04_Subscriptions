import assert from 'node:assert/strict'
import test from 'node:test'
import type { ActionLogEntry } from './types.ts'
import {
  advanceDate,
  anchorLabel,
  cycleLabel,
  daysUntil,
  defaultLeadDays,
  effectiveCycleDays,
  effectiveLeadDays,
  todayIsoDateInWarsaw,
  formatAnchor,
  isDateAlignedWithAnchor,
  isValidAnchor,
  isValidIsoDate,
  nextPaymentAfterPaid,
  parseAnchor,
  paymentForecastMismatch,
  previousDate,
  relativePaymentLabel,
  simulateOccurrences,
  subtractDays,
} from './schedule.ts'

test('empty anchor adds the cycle length', () => {
  assert.equal(advanceDate('2026-01-31', 30, ''), '2026-03-02')
  assert.equal(advanceDate('2026-03-15', 365, ''), '2027-03-15')
})

test('+N days legacy anchor is still read as a fixed day interval', () => {
  assert.equal(advanceDate('2026-01-31', 30, '+30 dni'), '2026-03-02')
  assert.equal(advanceDate('2026-12-20', 14, '+14 dni'), '2027-01-03')
  assert.deepEqual(parseAnchor('+14 dni'), { kind: 'plusDays', days: 14 })
})

test('calendar anchors start from the period start and clamp to short periods', () => {
  assert.equal(advanceDate('2026-01-20', 30, 'miesiąc 4'), '2026-02-05')
  assert.equal(advanceDate('2026-01-31', 30, 'miesiąc 30'), '2026-02-28')
  assert.equal(advanceDate('2028-01-31', 30, 'miesiąc 30'), '2028-02-29')
  assert.equal(advanceDate('2026-01-31', 30, 'miesiąc -1'), '2026-02-28')
  assert.equal(advanceDate('2026-02-28', 30, 'miesiąc -1'), '2026-03-31')
  assert.equal(advanceDate('2026-10-15', 90, 'kwartał -1'), '2026-12-31')
  assert.equal(advanceDate('2026-12-31', 90, 'kwartał -1'), '2027-03-31')
  assert.equal(advanceDate('2026-12-15', 365, 'rok 0'), '2027-01-01')
  assert.equal(advanceDate('2026-12-15', 365, 'rok -1'), '2026-12-31')
  assert.equal(advanceDate('2026-12-31', 365, 'rok -1'), '2027-12-31')
})

test('day-of-month anchor moves to the next matching day and clamps short months', () => {
  assert.equal(advanceDate('2026-12-05', 30, 'dzień 5'), '2027-01-05')
  assert.equal(advanceDate('2026-01-20', 30, 'dzień 5'), '2026-02-05')
  assert.equal(advanceDate('2026-01-20', 30, 'dzień 31'), '2026-01-31')
  assert.equal(advanceDate('2026-01-31', 30, 'dzień 31'), '2026-02-28')
  assert.equal(advanceDate('2028-01-31', 30, 'dzien 31'), '2028-02-29')
})

test('quarter-end anchor moves to the next quarter end', () => {
  assert.equal(advanceDate('2026-10-15', 90, 'koniec kwartału'), '2026-12-31')
  assert.equal(advanceDate('2026-12-31', 90, 'koniec kwartalu'), '2027-03-31')
  assert.equal(advanceDate('2026-01-01', 90, 'koniec kwartału'), '2026-03-31')
})

test('anchor validation rejects unknown text', () => {
  assert.equal(isValidAnchor(''), true)
  assert.equal(isValidAnchor('+30 dni'), true)
  assert.equal(isValidAnchor('dzień 5'), true)
  assert.equal(isValidAnchor('dzien 31'), true)
  assert.equal(isValidAnchor('koniec kwartału'), true)
  assert.equal(isValidAnchor('koniec kwartalu'), true)
  assert.equal(isValidAnchor('dzień 32'), false)
  assert.equal(isValidAnchor('+0 dni'), false)
  assert.equal(isValidAnchor('co miesiąc'), false)
})

test('unknown or invalid anchors throw instead of falling back to the cycle', () => {
  assert.throws(() => advanceDate('2026-12-16', 30, 'co miesiąc'), /Nieznana kotwica daty/)
  assert.throws(() => advanceDate('2026-12-16', 30, 'koniec kwartaXYZ'), /Nieznana kotwica daty/)
  assert.throws(() => advanceDate('2026-12-16', 30, 'dzień 32'), /Niepoprawna kotwica daty/)
  assert.throws(() => advanceDate('2026-12-16', 30, '+0 dni'), /Niepoprawna kotwica daty/)
  assert.throws(() => advanceDate('2026-12-16', 0, ''), /Niepoprawny cykl płatności/)
})

test('relative payment labels describe days and overdue dates', () => {
  assert.equal(daysUntil('2026-12-20', '2026-12-16'), 4)
  assert.equal(subtractDays('2026-12-16', 30), '2026-11-16')
  assert.equal(relativePaymentLabel(-2), '2 dni po terminie')
  assert.equal(relativePaymentLabel(0), 'dziś')
  assert.equal(relativePaymentLabel(1), 'jutro')
  assert.equal(relativePaymentLabel(5), 'za 5 dni')
})

test('structured anchors round-trip through the stored format and have UI labels', () => {
  assert.deepEqual(parseAnchor(''), { kind: 'cycle' })
  assert.deepEqual(parseAnchor('miesiąc 4'), { kind: 'month', offset: 4 })
  assert.deepEqual(parseAnchor('kwartał -1'), { kind: 'quarter', offset: -1 })
  assert.deepEqual(parseAnchor('rok 14'), { kind: 'year', offset: 14 })
  assert.deepEqual(parseAnchor('dzień 5'), { kind: 'month', offset: 4 })
  assert.deepEqual(parseAnchor('koniec kwartału'), { kind: 'quarter', offset: -1 })
  assert.deepEqual(parseAnchor('+14 dni'), { kind: 'plusDays', days: 14 })
  assert.equal(formatAnchor({ kind: 'cycle' }), '')
  assert.equal(formatAnchor({ kind: 'month', offset: 4 }), 'miesiąc 4')
  assert.equal(formatAnchor({ kind: 'quarter', offset: -1 }), 'kwartał -1')
  assert.equal(formatAnchor({ kind: 'year', offset: 14 }), 'rok 14')
  assert.equal(formatAnchor({ kind: 'plusDays', days: 14 }), '+14 dni')
  assert.equal(anchorLabel('dzień 5'), 'dzień 5 miesiąca')
  assert.equal(anchorLabel('miesiąc -1'), 'koniec miesiąca')
  assert.equal(anchorLabel('kwartał 0'), 'pierwszy dzień kwartału')
  assert.equal(anchorLabel('kwartał -1'), 'koniec kwartału')
  assert.equal(anchorLabel('rok 14'), '14 dni od początku roku')
  assert.equal(anchorLabel('rok -1'), 'koniec roku')
  assert.equal(anchorLabel('+14 dni'), '+14 dni')
})

test('previous date is the inverse of the anchor rules', () => {
  assert.equal(previousDate('2026-12-20', 14, '+14 dni'), '2026-12-06')
  assert.equal(previousDate('2027-01-05', 30, 'dzień 5'), '2026-12-05')
  assert.equal(previousDate('2026-01-20', 30, 'dzień 5'), '2026-01-05')
  assert.equal(previousDate('2026-03-31', 30, 'dzień 31'), '2026-02-28')
  assert.equal(previousDate('2027-03-31', 90, 'koniec kwartału'), '2026-12-31')
  assert.equal(previousDate('2026-10-15', 90, 'koniec kwartału'), '2026-09-30')
  assert.equal(previousDate('2026-01-31', 30, ''), '2026-01-01')
  assert.throws(() => previousDate('2026-12-20', 30, 'zła kotwica'), /Nieznana kotwica daty/)
})

test('simulation returns two occurrences back, the next payment, and six forward', () => {
  const cycle = simulateOccurrences('2026-12-20', 30, '', 2, 6)
  assert.equal(cycle.length, 9)
  assert.deepEqual(cycle.map((item) => item.offset), [-2, -1, 0, 1, 2, 3, 4, 5, 6])
  assert.equal(cycle[2].date, '2026-12-20')
  assert.equal(cycle[0].date, '2026-10-21')
  assert.equal(cycle[8].date, '2027-06-18')

  const anchored = simulateOccurrences('2027-01-05', 30, 'dzień 5', 2, 6)
  assert.deepEqual(anchored.map((item) => item.date), [
    '2026-11-05',
    '2026-12-05',
    '2027-01-05',
    '2027-02-05',
    '2027-03-05',
    '2027-04-05',
    '2027-05-05',
    '2027-06-05',
    '2027-07-05',
  ])
})

test('cycle label follows the effective anchor cycle', () => {
  assert.equal(cycleLabel(30, ''), 'co 30 dni')
  assert.equal(cycleLabel(30, '+30 dni'), 'co 30 dni')
  assert.equal(cycleLabel(30, '+14 dni'), 'co 14 dni')
  assert.equal(cycleLabel(365, ''), 'co rok')
  assert.equal(cycleLabel(30, 'dzień 5'), 'co miesiąc')
  assert.equal(cycleLabel(90, 'koniec kwartału'), 'co kwartał')
})

test('effective cycle days come from the anchor when it overrides the cycle', () => {
  assert.equal(effectiveCycleDays(30, ''), 30)
  assert.equal(effectiveCycleDays(30, '+14 dni'), 14)
  assert.equal(effectiveCycleDays(30, 'dzień 5'), 30)
  assert.equal(effectiveCycleDays(30, 'koniec kwartału'), 90)
})

test('default lead days follow cycle thresholds and explicit values win', () => {
  assert.equal(defaultLeadDays(7), 2)
  assert.equal(defaultLeadDays(10), 2)
  assert.equal(defaultLeadDays(11), 7)
  assert.equal(defaultLeadDays(30), 7)
  assert.equal(defaultLeadDays(45), 7)
  assert.equal(defaultLeadDays(90), 14)
  assert.equal(defaultLeadDays(200), 14)
  assert.equal(defaultLeadDays(201), 30)
  assert.equal(defaultLeadDays(365), 30)
  assert.equal(effectiveLeadDays(-1, 7, ''), 2)
  assert.equal(effectiveLeadDays(-1, 30, ''), 7)
  assert.equal(effectiveLeadDays(-1, 30, 'rok 0'), 30)
  assert.equal(effectiveLeadDays(0, 30, ''), 0)
  assert.equal(effectiveLeadDays(5, 365, ''), 5)
})

test('a 365-day yearly cycle keeps the calendar date across leap years', () => {
  assert.equal(advanceDate('2027-03-01', 365, ''), '2028-03-01')
  assert.equal(advanceDate('2028-02-29', 365, ''), '2029-02-28')
  assert.equal(previousDate('2029-02-28', 365, ''), '2028-02-28')
  assert.equal(previousDate('2028-03-01', 365, ''), '2027-03-01')
})

test('strict dates reject impossible calendar dates', () => {
  assert.equal(isValidIsoDate('2026-02-28'), true)
  assert.equal(isValidIsoDate('2028-02-29'), true)
  assert.equal(isValidIsoDate('2026-02-31'), false)
  assert.equal(isValidIsoDate('2026-2-3'), false)
  assert.throws(() => advanceDate('2026-02-31', 30, ''), /Niepoprawna data/)
})

test('date alignment with anchor rejects dates outside the anchor grid', () => {
  assert.equal(isDateAlignedWithAnchor('2027-01-05', 'dzień 5'), true)
  assert.equal(isDateAlignedWithAnchor('2027-01-20', 'dzień 5'), false)
  assert.equal(isDateAlignedWithAnchor('2026-02-28', 'dzień 31'), true)
  assert.equal(isDateAlignedWithAnchor('2026-12-31', 'koniec kwartału'), true)
  assert.equal(isDateAlignedWithAnchor('2026-10-15', 'koniec kwartału'), false)
  assert.equal(isDateAlignedWithAnchor('2026-02-31', 'dzień 5'), false)
  assert.equal(isDateAlignedWithAnchor('2026-02-28', 'miesiąc -1'), true)
  assert.equal(isDateAlignedWithAnchor('2026-02-27', 'miesiąc -1'), false)
  assert.equal(isDateAlignedWithAnchor('2027-01-15', 'rok 14'), true)
  assert.equal(isDateAlignedWithAnchor('2027-01-14', 'rok 14'), false)
})

test('Warsaw date crosses midnight at the UTC boundary', () => {
  assert.equal(todayIsoDateInWarsaw(new Date('2026-12-16T22:59:59.000Z')), '2026-12-16')
  assert.equal(todayIsoDateInWarsaw(new Date('2026-12-16T23:00:00.000Z')), '2026-12-17')
  assert.equal(todayIsoDateInWarsaw(new Date('2026-07-15T22:30:00.000Z')), '2026-07-16')
})

test('next payment stops after end_date while the last term is still allowed', () => {
  assert.deepEqual(nextPaymentAfterPaid('2026-12-16', 30, '', '2026-12-16', '2027-01-14'), {
    nextPayment: '',
    skipped: 0,
  })
  assert.deepEqual(nextPaymentAfterPaid('2026-12-16', 30, '', '2026-12-16', '2027-01-15'), {
    nextPayment: '2027-01-15',
    skipped: 0,
  })
  assert.deepEqual(nextPaymentAfterPaid('2025-01-15', 30, '', '2026-12-16', '2026-12-31'), {
    nextPayment: '',
    skipped: 23,
  })
  assert.deepEqual(
    simulateOccurrences('2026-12-20', 30, '', 0, 6, '2027-02-01').map((item) => item.date),
    ['2026-12-20', '2027-01-19'],
  )
})

test('payment forecast mismatch flags different day and amount', () => {
  const subscription = {
    id: 's1',
    user: 'u1',
    name: 'Test',
    amount: 50,
    currency: 'PLN',
    cycle_days: 30,
    anchor: '',
    next_payment: '2027-01-05',
    end_date: '',
    status: 'active' as const,
    type: 'subscription' as const,
    notes: '',
    lead_days: -1,
    estimated: false,
  }
  const payment = {
    id: 'p1',
    user: 'u1',
    subscription: 's1',
    name: 'Test',
    amount: 50,
    currency: 'PLN',
    paid_on: '2027-01-05',
    scheduled_for: '2027-01-05',
    notes: '',
  }
  const forecast = { amount: 50, currency: 'PLN', estimated: false }
  assert.deepEqual(paymentForecastMismatch(payment, subscription), { day: false, amount: false, forecast })
  assert.deepEqual(paymentForecastMismatch({ ...payment, paid_on: '2027-01-04' }, subscription), {
    day: false,
    amount: false,
    forecast,
  })
  assert.deepEqual(paymentForecastMismatch({ ...payment, paid_on: '2027-01-06' }, subscription), {
    day: true,
    amount: false,
    forecast,
  })
  assert.deepEqual(paymentForecastMismatch({ ...payment, amount: 49.99 }, subscription), {
    day: false,
    amount: true,
    forecast,
  })
  assert.deepEqual(
    paymentForecastMismatch({ ...payment, amount: 49.99 }, { ...subscription, estimated: true }),
    { day: false, amount: false, forecast: { ...forecast, estimated: true } },
  )
  assert.deepEqual(
    paymentForecastMismatch({ ...payment, amount: 55.01 }, { ...subscription, estimated: true }),
    { day: false, amount: true, forecast: { ...forecast, estimated: true } },
  )
  assert.deepEqual(
    paymentForecastMismatch({ ...payment, currency: 'EUR' }, { ...subscription, estimated: true }),
    { day: false, amount: true, forecast: { ...forecast, estimated: true } },
  )
  assert.deepEqual(paymentForecastMismatch(payment, undefined), { day: false, amount: false, forecast: null })
})

test('estimated subscriptions flag amount differences above 10 percent', () => {
  const subscription = {
    id: 's1',
    user: 'u1',
    name: 'Test',
    amount: 100,
    currency: 'PLN',
    cycle_days: 30,
    anchor: '',
    next_payment: '2027-01-05',
    end_date: '',
    status: 'active' as const,
    type: 'subscription' as const,
    notes: '',
    lead_days: -1,
    estimated: true,
  }
  const payment = {
    id: 'p1',
    user: 'u1',
    subscription: 's1',
    name: 'Test',
    amount: 110,
    currency: 'PLN',
    paid_on: '2027-01-05',
    scheduled_for: '2027-01-05',
    notes: '',
  }
  const forecast = { amount: 100, currency: 'PLN', estimated: true }
  assert.deepEqual(paymentForecastMismatch(payment, subscription), { day: false, amount: false, forecast })
  assert.deepEqual(paymentForecastMismatch({ ...payment, amount: 110.01 }, subscription), { day: false, amount: true, forecast })
  assert.deepEqual(paymentForecastMismatch({ ...payment, amount: 90 }, subscription), { day: false, amount: false, forecast })
  assert.deepEqual(paymentForecastMismatch({ ...payment, amount: 89.99 }, subscription), { day: false, amount: true, forecast })
})

test('payment forecast mismatch uses the price effective on the payment date', () => {
  const subscription = {
    id: 's1',
    user: 'u1',
    name: 'Spotify',
    amount: 26.99,
    currency: 'PLN',
    cycle_days: 30,
    anchor: '',
    next_payment: '2027-01-10',
    end_date: '',
    status: 'active' as const,
    type: 'subscription' as const,
    notes: '',
    lead_days: -1,
    estimated: false,
  }
  const log = (id: string, effectiveOn: string, before: number, after: number): ActionLogEntry => ({
    id,
    user: 'u1',
    entity: 'payment',
    entity_id: 's1',
    action: 'update',
    before: { ...subscription, amount: before },
    after: { ...subscription, amount: after },
    effective_on: effectiveOn,
    created: `${effectiveOn} 00:00:00.000Z`,
  })
  const logs = [
    log('l1', '2025-11-10', 12, 23.99),
    log('l2', '2026-05-10', 23.99, 26.99),
  ]
  const payment = {
    id: 'p1',
    user: 'u1',
    subscription: 's1',
    name: 'Spotify',
    amount: 23.99,
    currency: 'PLN',
    paid_on: '2025-12-11',
    scheduled_for: '2025-12-11',
    notes: '',
  }
  assert.deepEqual(paymentForecastMismatch(payment, subscription, logs), {
    day: false,
    amount: false,
    forecast: { amount: 23.99, currency: 'PLN', estimated: false },
  })
  assert.deepEqual(
    paymentForecastMismatch({ ...payment, paid_on: '2025-10-11', scheduled_for: '2025-10-11', amount: 12 }, subscription, logs),
    { day: false, amount: false, forecast: { amount: 12, currency: 'PLN', estimated: false } },
  )
  assert.deepEqual(
    paymentForecastMismatch({ ...payment, paid_on: '2026-05-11', scheduled_for: '2026-05-11' }, subscription, logs),
    { day: false, amount: true, forecast: { amount: 26.99, currency: 'PLN', estimated: false } },
  )
  assert.deepEqual(
    paymentForecastMismatch(
      { ...payment, paid_on: '2026-05-11', scheduled_for: '2026-05-11', amount: 26.99 },
      subscription,
      logs,
    ),
    { day: false, amount: false, forecast: { amount: 26.99, currency: 'PLN', estimated: false } },
  )
})

test('marking a payment paid moves overdue schedules past today and reports skipped periods', () => {
  assert.deepEqual(nextPaymentAfterPaid('2026-12-16', 30, '', '2026-12-16'), {
    nextPayment: '2027-01-15',
    skipped: 0,
  })
  assert.deepEqual(nextPaymentAfterPaid('2025-01-15', 30, '', '2026-12-16'), {
    nextPayment: '2027-01-05',
    skipped: 23,
  })
  assert.deepEqual(nextPaymentAfterPaid('2027-01-05', 30, 'dzień 5', '2027-01-05'), {
    nextPayment: '2027-02-05',
    skipped: 0,
  })
})
