import assert from 'node:assert/strict'
import test from 'node:test'
import { describeActionLog } from './actionLog.ts'
import type { ActionLogEntry, Payment, Subscription } from './types.ts'

const payment: Subscription = {
  id: 'pay1',
  user: 'u1',
  name: 'Netflix',
  amount: 100,
  currency: 'PLN',
  cycle_days: 30,
  anchor: '',
  next_payment: '2026-12-20',
  end_date: '',
  status: 'active',
  type: 'subscription',
  notes: '',
  lead_days: 7,
  estimated: false,
}

const event: Payment = {
  id: 'ev1',
  user: 'u1',
  subscription: 'pay1',
  name: 'Netflix',
  amount: 100,
  currency: 'PLN',
  paid_on: '2026-12-20',
  scheduled_for: '2026-12-20',
  notes: '',
}

const entry = (
  overrides: Partial<ActionLogEntry> & Pick<ActionLogEntry, 'entity' | 'action'>,
): ActionLogEntry => ({
  id: 'log1',
  user: 'u1',
  entity_id: 'pay1',
  before: null,
  after: null,
  effective_on: '',
  created: '2026-12-18 10:00:00.000Z',
  ...overrides,
})

test('action log describes payment creation and changes in readable Polish', () => {
  const created = describeActionLog(entry({ entity: 'payment', action: 'create', after: payment }))
  assert.equal(created.title, 'Dodano płatność „Netflix”')
  assert.match(created.details, /100,00/)
  assert.match(created.details, /Subskrypcja/)

  const paused = describeActionLog(
    entry({
      entity: 'payment',
      action: 'update',
      before: payment,
      after: { ...payment, status: 'paused' },
    }),
  )
  assert.equal(paused.title, 'Wstrzymano płatność „Netflix”')
  assert.match(paused.details, /Status: Aktywna → Wstrzymana/)

  const resumed = describeActionLog(
    entry({
      entity: 'payment',
      action: 'update',
      before: { ...payment, status: 'paused' },
      after: payment,
    }),
  )
  assert.equal(resumed.title, 'Wznowiono płatność „Netflix”')

  const typeChanged = describeActionLog(
    entry({
      entity: 'payment',
      action: 'update',
      before: payment,
      after: { ...payment, type: 'invoice' },
    }),
  )
  assert.equal(typeChanged.title, 'Zmieniono typ płatności „Netflix”')
  assert.match(typeChanged.details, /Typ: Subskrypcja → Faktura/)

  const priceChanged = describeActionLog(
    entry({
      entity: 'payment',
      action: 'update',
      before: payment,
      after: { ...payment, amount: 120, currency: 'USD' },
    }),
  )
  assert.match(priceChanged.title, /Zmiana ceny „Netflix”/)
  assert.match(
    priceChanged.details.replace(/\u00a0/g, ' '),
    /Kwota: 100,00 zł → 120,00 USD/,
  )
  assert.match(priceChanged.details, /Waluta: PLN → USD/)

  const planChanged = describeActionLog(
    entry({
      entity: 'payment',
      action: 'update',
      before: { ...payment, amount: 750, cycle_days: 365 },
      after: { ...payment, amount: 75, cycle_days: 30 },
    }),
  )
  assert.match(planChanged.title, /Zmiana ceny „Netflix”/)
  assert.match(
    planChanged.details.replace(/\u00a0/g, ' '),
    /Kwota: 750,00 zł → 75,00 zł/,
  )
  assert.match(planChanged.details, /Cykl \(dni\): 365 → 30/)
})

test('action log describes payment events and currency rates', () => {
  const eventCreated = describeActionLog(entry({ entity: 'payment_event', action: 'create', after: event }))
  assert.equal(eventCreated.title, 'Dodano zdarzenie płatności „Netflix”')
  assert.match(eventCreated.details, /20\.12\.2026/)

  const noteChanged = describeActionLog(
    entry({
      entity: 'payment_event',
      action: 'update',
      before: event,
      after: { ...event, notes: 'Jednorazowy rabat' },
    }),
  )
  assert.equal(noteChanged.title, 'Zmieniono komentarz zdarzenia płatności „Netflix”')
  assert.match(noteChanged.details, /Komentarz: +→ Jednorazowy rabat/)

  const rateUpdated = describeActionLog(
    entry({
      entity: 'currency_rate',
      action: 'update',
      before: { id: 'r1', user: 'u1', code: 'EUR', rate_to_base: 4 },
      after: { id: 'r1', user: 'u1', code: 'EUR', rate_to_base: 4.1 },
    }),
  )
  assert.equal(rateUpdated.title, 'Zmieniono kurs EUR')
  assert.match(rateUpdated.details, /Kurs: 4 → 4\.1/)
})
