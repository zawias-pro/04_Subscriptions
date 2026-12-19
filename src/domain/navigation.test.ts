import assert from 'node:assert/strict'
import test from 'node:test'
import { DEFAULT_NAV_STATE, parseNavState, sameNavState } from './navigation.ts'

test('navigation state parses valid history entries and rejects broken ones', () => {
  assert.deepEqual(parseNavState({ tab: 'register', selectedId: 'sub1', selectedPaymentId: null }), {
    tab: 'register',
    selectedId: 'sub1',
    selectedPaymentId: null,
  })
  assert.deepEqual(parseNavState({ tab: 'payments', selectedId: 'sub1', selectedPaymentId: 'pay1' }), {
    tab: 'payments',
    selectedId: null,
    selectedPaymentId: 'pay1',
  })
  assert.deepEqual(parseNavState({ tab: 'unknown', selectedId: 42 }), DEFAULT_NAV_STATE)
  assert.deepEqual(parseNavState({ tab: 'past' }), DEFAULT_NAV_STATE)
  assert.deepEqual(parseNavState(null), DEFAULT_NAV_STATE)
  assert.equal(
    sameNavState(
      { tab: 'register', selectedId: 'a', selectedPaymentId: null },
      { tab: 'register', selectedId: 'a', selectedPaymentId: null },
    ),
    true,
  )
  assert.equal(
    sameNavState(
      { tab: 'register', selectedId: 'a', selectedPaymentId: null },
      { tab: 'register', selectedId: null, selectedPaymentId: null },
    ),
    false,
  )
})
