import assert from 'node:assert/strict'
import test from 'node:test'
import {
  advanceDate,
  anchorLabel,
  cycleLabel,
  daysUntil,
  formatAnchor,
  isValidAnchor,
  parseAnchor,
  relativePaymentLabel,
  subtractDays,
} from './schedule.ts'

test('empty anchor adds the cycle length', () => {
  assert.equal(advanceDate('2026-01-31', 30, ''), '2026-03-02')
  assert.equal(advanceDate('2026-03-15', 365, ''), '2027-03-15')
})

test('+N days anchor moves by exact days', () => {
  assert.equal(advanceDate('2026-01-31', 30, '+30 dni'), '2026-03-02')
  assert.equal(advanceDate('2026-12-20', 14, '+14 dni'), '2027-01-03')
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
  assert.deepEqual(parseAnchor('+14 dni'), { kind: 'plusDays', days: 14 })
  assert.deepEqual(parseAnchor('dzień 5'), { kind: 'dayOfMonth', day: 5 })
  assert.deepEqual(parseAnchor('koniec kwartału'), { kind: 'quarterEnd' })
  assert.equal(formatAnchor({ kind: 'cycle' }), '')
  assert.equal(formatAnchor({ kind: 'plusDays', days: 14 }), '+14 dni')
  assert.equal(formatAnchor({ kind: 'dayOfMonth', day: 5 }), 'dzień 5')
  assert.equal(formatAnchor({ kind: 'quarterEnd' }), 'koniec kwartału')
  assert.equal(anchorLabel('dzień 5'), 'dzień 5 miesiąca')
  assert.equal(anchorLabel('+14 dni'), '+14 dni')
  assert.equal(anchorLabel('koniec kwartału'), 'koniec kwartału')
})

test('cycle label shows the anchor only when it changes the schedule', () => {
  assert.equal(cycleLabel(30, ''), 'co 30 dni')
  assert.equal(cycleLabel(30, '+30 dni'), 'co 30 dni')
  assert.equal(cycleLabel(30, '+14 dni'), 'co 30 dni, kotwica: +14 dni')
  assert.equal(cycleLabel(365, ''), 'co rok')
  assert.equal(cycleLabel(30, 'dzień 5'), 'co 30 dni, kotwica: dzień 5 miesiąca')
  assert.equal(cycleLabel(90, 'koniec kwartału'), 'co 90 dni, kotwica: koniec kwartału')
})
