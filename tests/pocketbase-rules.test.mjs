import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import PocketBase from 'pocketbase'

const binary = process.env.POCKETBASE_BIN
const root = dirname(dirname(fileURLToPath(import.meta.url)))

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const waitFor = async (check, timeoutMs = 5000) => {
  const started = Date.now()
  while (Date.now() - started < timeoutMs) {
    const value = await check()
    if (value) return value
    await wait(100)
  }
  throw new Error('Timed out waiting for PocketBase state')
}

test('PocketBase rules, schema validation and hooks enforce ownership and rate usage', { skip: !binary }, async () => {
  const dataDir = mkdtempSync(join(tmpdir(), 'subscriptions-pb-'))
  const port = 18200 + Math.floor(Math.random() * 1000)
  const base = `http://127.0.0.1:${port}`
  const superuser = spawnSync(
    binary,
    ['superuser', 'upsert', 'admin@example.com', 'strong-admin-pass', '--dir', dataDir],
    { encoding: 'utf8' },
  )
  assert.equal(superuser.status, 0, superuser.stderr || superuser.stdout)

  const server = spawn(
    binary,
    [
      'serve',
      `--http=127.0.0.1:${port}`,
      `--dir=${dataDir}`,
      `--migrationsDir=${join(root, 'pb_migrations')}`,
      `--hooksDir=${join(root, 'pb_hooks')}`,
    ],
    { stdio: ['ignore', 'pipe', 'pipe'] },
  )
  let logs = ''
  server.stdout.on('data', (chunk) => (logs += chunk))
  server.stderr.on('data', (chunk) => (logs += chunk))

  const api = async (path, options = {}, token) => {
    const headers = { 'Content-Type': 'application/json', ...(options.headers || {}) }
    if (token) headers.Authorization = token
    const response = await fetch(base + path, { ...options, headers })
    const text = await response.text()
    let body = text
    try {
      body = JSON.parse(text)
    } catch {}
    return { status: response.status, body }
  }
  const auth = async (collection, email, password) => {
    const result = await api(`/api/collections/${collection}/auth-with-password`, {
      method: 'POST',
      body: JSON.stringify({ identity: email, password }),
    })
    assert.equal(result.status, 200, JSON.stringify(result.body))
    return result.body.token
  }

  try {
    let healthy = false
    for (let attempt = 0; attempt < 40 && !healthy; attempt++) {
      try {
        const response = await fetch(`${base}/api/health`)
        healthy = response.ok
      } catch {}
      if (!healthy) await wait(150)
    }
    assert.ok(healthy, `PocketBase did not start: ${logs}`)

    const admin = await auth('_superusers', 'admin@example.com', 'strong-admin-pass')
    const createUser = async (email) => {
      const result = await api(
        '/api/collections/users/records',
        {
          method: 'POST',
          body: JSON.stringify({
            email,
            password: 'user-pass-1234',
            passwordConfirm: 'user-pass-1234',
            base_currency: 'EUR',
          }),
        },
        admin,
      )
      assert.equal(result.status, 200, JSON.stringify(result.body))
      return result.body
    }
    const userA = await createUser('a@example.com')
    const userB = await createUser('b@example.com')
    const tokenA = await auth('users', 'a@example.com', 'user-pass-1234')
    const tokenB = await auth('users', 'b@example.com', 'user-pass-1234')
    const warsawToday = new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/Warsaw' })
    const shiftDays = (iso, days) => {
      const date = new Date(`${iso}T00:00:00.000Z`)
      date.setUTCDate(date.getUTCDate() + days)
      return date.toISOString().slice(0, 10)
    }

    const subPayload = {
      user: userA.id,
      name: 'Netflix',
      amount: 100,
      currency: 'EUR',
      cycle_days: 30,
      anchor: '',
      next_payment: `${shiftDays(warsawToday, 30)} 00:00:00.000Z`,
      status: 'active',
      type: 'subscription',
      notes: '',
      lead_days: 7,
      estimated: false,
    }
    const subA = await api('/api/collections/subscriptions/records', { method: 'POST', body: JSON.stringify(subPayload) }, tokenA)
    assert.equal(subA.status, 200, JSON.stringify(subA.body))

    const unauthToken = await api('/api/subscriptions/tokens', {
      method: 'POST',
      body: JSON.stringify({ name: 'No auth' }),
    })
    assert.ok(unauthToken.status === 401 || unauthToken.status === 403)
    const createdToken = await api(
      '/api/subscriptions/tokens',
      { method: 'POST', body: JSON.stringify({ name: 'MCP client' }) },
      tokenA,
    )
    assert.equal(createdToken.status, 201, JSON.stringify(createdToken.body))
    assert.match(String(createdToken.body.token), /^sub_[A-Za-z0-9]+$/)
    const tokenListA = await api('/api/collections/api_tokens/records', {}, tokenA)
    assert.equal(tokenListA.status, 200)
    assert.equal(tokenListA.body.items.length, 1)
    assert.equal(tokenListA.body.items[0].name, 'MCP client')
    assert.equal('token_hash' in tokenListA.body.items[0], false)
    const tokenListB = await api('/api/collections/api_tokens/records', {}, tokenB)
    assert.equal(tokenListB.status, 200)
    assert.equal(tokenListB.body.items.length, 0)
    const patchTokenA = await api(
      `/api/collections/api_tokens/records/${createdToken.body.id}`,
      { method: 'PATCH', body: JSON.stringify({ name: 'Hacked' }) },
      tokenA,
    )
    assert.ok(patchTokenA.status === 403 || patchTokenA.status === 404)
    const deleteTokenB = await api(
      `/api/collections/api_tokens/records/${createdToken.body.id}`,
      { method: 'DELETE' },
      tokenB,
    )
    assert.ok(deleteTokenB.status === 403 || deleteTokenB.status === 404)
    const session = await api('/api/subscriptions/session', {
      method: 'POST',
      headers: { 'X-API-Token': createdToken.body.token },
    })
    assert.equal(session.status, 200, JSON.stringify(session.body))
    assert.equal(session.body.record.id, userA.id)
    assert.equal(typeof session.body.token, 'string')
    const subViaSession = await api(
      `/api/collections/subscriptions/records/${subA.body.id}`,
      {},
      session.body.token,
    )
    assert.equal(subViaSession.status, 200)
    const badSession = await api('/api/subscriptions/session', {
      method: 'POST',
      headers: { 'X-API-Token': 'sub_invalid' },
    })
    assert.equal(badSession.status, 401)
    const deleteTokenA = await api(
      `/api/collections/api_tokens/records/${createdToken.body.id}`,
      { method: 'DELETE' },
      tokenA,
    )
    assert.equal(deleteTokenA.status, 204)
    const revokedSession = await api('/api/subscriptions/session', {
      method: 'POST',
      headers: { 'X-API-Token': createdToken.body.token },
    })
    assert.equal(revokedSession.status, 401)

    for (const [label, overrides] of [
      ['invalid anchor text', { name: 'Bad 1', anchor: 'co miesiąc' }],
      ['out-of-range day anchor', { name: 'Bad 2', anchor: 'dzień 32' }],
      ['out-of-range month anchor', { name: 'Bad 5', anchor: 'miesiąc 31' }],
      ['out-of-range year anchor', { name: 'Bad 6', anchor: 'rok 366' }],
      ['non-integer cycle', { name: 'Bad 3', cycle_days: 1.5 }],
      ['missing currency', { name: 'Bad 4', currency: '' }],
    ]) {
      const result = await api(
        '/api/collections/subscriptions/records',
        { method: 'POST', body: JSON.stringify({ ...subPayload, ...overrides }) },
        tokenA,
      )
      assert.equal(result.status, 400, `${label}: ${JSON.stringify(result.body)}`)
    }

    const fifthNextMonth = new Date(`${warsawToday}T00:00:00.000Z`);
    fifthNextMonth.setUTCMonth(fifthNextMonth.getUTCMonth() + 1, 5);
    const monthAnchorSub = await api(
      '/api/collections/subscriptions/records',
      {
        method: 'POST',
        body: JSON.stringify({
          ...subPayload,
          name: 'Month anchor',
          anchor: 'miesiąc 4',
          next_payment: `${fifthNextMonth.toISOString().slice(0, 10)} 00:00:00.000Z`,
          end_date: `${shiftDays(fifthNextMonth.toISOString().slice(0, 10), 180)} 00:00:00.000Z`,
          lead_days: -1,
        }),
      },
      tokenA,
    );
    assert.equal(monthAnchorSub.status, 200, JSON.stringify(monthAnchorSub.body));
    assert.equal(monthAnchorSub.body.lead_days, -1);

    const listB = await api('/api/collections/subscriptions/records', {}, tokenB)
    assert.equal(listB.status, 200)
    assert.equal(listB.body.items.length, 0)
    for (const [method, path, body] of [
      ['GET', `/api/collections/subscriptions/records/${subA.body.id}`],
      ['PATCH', `/api/collections/subscriptions/records/${subA.body.id}`, { name: 'Hacked' }],
      ['DELETE', `/api/collections/subscriptions/records/${subA.body.id}`],
    ]) {
      const result = await api(path, { method, body: body ? JSON.stringify(body) : undefined }, tokenB)
      assert.ok(result.status === 404 || result.status === 403, `${method} ${path}: ${result.status}`)
    }

    const listUsers = await api('/api/collections/users/records', {}, tokenB)
    assert.ok(listUsers.status === 403 || listUsers.status === 404)
    const viewUserA = await api(`/api/collections/users/records/${userA.id}`, {}, tokenB)
    assert.ok(viewUserA.status === 403 || viewUserA.status === 404)
    const updateUserA = await api(
      `/api/collections/users/records/${userA.id}`,
      { method: 'PATCH', body: JSON.stringify({ base_currency: 'USD' }) },
      tokenB,
    )
    assert.ok(updateUserA.status === 403 || updateUserA.status === 404)
    const updateSelf = await api(
      `/api/collections/users/records/${userA.id}`,
      { method: 'PATCH', body: JSON.stringify({ base_currency: 'PLN' }) },
      tokenA,
    )
    assert.equal(updateSelf.status, 200)
    assert.equal(updateSelf.body.base_currency, 'PLN')

    const subB = await api(
      '/api/collections/subscriptions/records',
      { method: 'POST', body: JSON.stringify({ ...subPayload, user: userB.id, name: 'B sub' }) },
      tokenB,
    )
    assert.equal(subB.status, 200)
    const moveB = await api(
      `/api/collections/subscriptions/records/${subB.body.id}`,
      { method: 'PATCH', body: JSON.stringify({ user: userA.id }) },
      tokenB,
    )
    assert.equal(moveB.status, 403)

    const rateCZK = await api(
      '/api/collections/currency_rates/records',
      { method: 'POST', body: JSON.stringify({ user: userA.id, code: 'CZK', rate_to_base: 0.04 }) },
      tokenA,
    )
    assert.equal(rateCZK.status, 200)
    const subCZK = await api(
      '/api/collections/subscriptions/records',
      {
        method: 'POST',
        body: JSON.stringify({
          ...subPayload,
          name: 'Xbox',
          currency: 'CZK',
          next_payment: `${shiftDays(warsawToday, 40)} 00:00:00.000Z`,
        }),
      },
      tokenA,
    )
    assert.equal(subCZK.status, 200)
    const deleteUsedRate = await api(
      `/api/collections/currency_rates/records/${rateCZK.body.id}`,
      { method: 'DELETE' },
      tokenA,
    )
    assert.equal(deleteUsedRate.status, 400)
    assert.match(String(deleteUsedRate.body.message), /Xbox/)

    const pbA = new PocketBase(base)
    await pbA.collection('users').authWithPassword('a@example.com', 'user-pass-1234')
    const changeBase = pbA.createBatch()
    changeBase.collection('users').update(userA.id, { base_currency: 'CZK' })
    changeBase.collection('currency_rates').delete(rateCZK.body.id)
    await changeBase.send()
    const afterBase = await api(`/api/collections/users/records/${userA.id}`, {}, admin)
    assert.equal(afterBase.body.base_currency, 'CZK')
    const deletedBaseRate = await api(`/api/collections/currency_rates/records/${rateCZK.body.id}`, {}, admin)
    assert.ok(deletedBaseRate.status === 404 || deletedBaseRate.status === 403)

    const rateGBP = await api(
      '/api/collections/currency_rates/records',
      { method: 'POST', body: JSON.stringify({ user: userA.id, code: 'GBP', rate_to_base: 1.2 }) },
      tokenA,
    )
    assert.equal(rateGBP.status, 200)
    const deleteUnusedRate = await api(
      `/api/collections/currency_rates/records/${rateGBP.body.id}`,
      { method: 'DELETE' },
      tokenA,
    )
    assert.equal(deleteUnusedRate.status, 204)

    const paymentPayload = {
      user: userA.id,
      subscription: subA.body.id,
      name: 'Netflix',
      amount: 100,
      currency: 'EUR',
      paid_on: '2026-12-16 00:00:00.000Z',
      scheduled_for: '2026-12-16 00:00:00.000Z',
      notes: 'Jednorazowy rabat',
    }
    const pay1 = await api('/api/collections/payments/records', { method: 'POST', body: JSON.stringify(paymentPayload) }, tokenA)
    assert.equal(pay1.status, 200)
    assert.equal(pay1.body.notes, 'Jednorazowy rabat')
    const payLongNotes = await api(
      '/api/collections/payments/records',
      { method: 'POST', body: JSON.stringify({ ...paymentPayload, name: 'Long notes', notes: 'x'.repeat(2001) }) },
      tokenA,
    )
    assert.equal(payLongNotes.status, 400)
    const pay2 = await api('/api/collections/payments/records', { method: 'POST', body: JSON.stringify(paymentPayload) }, tokenA)
    assert.equal(pay2.status, 400)
    const payWithoutSubscription = await api(
      '/api/collections/payments/records',
      { method: 'POST', body: JSON.stringify({ ...paymentPayload, subscription: '' }) },
      tokenA,
    )
    assert.equal(payWithoutSubscription.status, 400)
    const payWithoutTerm = await api(
      '/api/collections/payments/records',
      { method: 'POST', body: JSON.stringify({ ...paymentPayload, subscription: subA.body.id, scheduled_for: '' }) },
      tokenA,
    )
    assert.equal(payWithoutTerm.status, 400)

    const movePaymentB = await api(
      `/api/collections/payments/records/${pay1.body.id}`,
      { method: 'PATCH', body: JSON.stringify({ amount: 1 }) },
      tokenB,
    )
    assert.ok(movePaymentB.status === 403 || movePaymentB.status === 404)
    const deletePaymentB = await api(
      `/api/collections/payments/records/${pay1.body.id}`,
      { method: 'DELETE' },
      tokenB,
    )
    assert.ok(deletePaymentB.status === 403 || deletePaymentB.status === 404)
    const editPaymentA = await api(
      `/api/collections/payments/records/${pay1.body.id}`,
      {
        method: 'PATCH',
        body: JSON.stringify({ amount: 150, paid_on: '2026-12-17 00:00:00.000Z', notes: 'Korekta komentarza' }),
      },
      tokenA,
    )
    assert.equal(editPaymentA.status, 200, JSON.stringify(editPaymentA.body))
    assert.equal(editPaymentA.body.amount, 150)
    assert.equal(editPaymentA.body.notes, 'Korekta komentarza')
    const deletePaymentA = await api(
      `/api/collections/payments/records/${pay1.body.id}`,
      { method: 'DELETE' },
      tokenA,
    )
    assert.equal(deletePaymentA.status, 204)

    const autoSub = await api(
      '/api/collections/subscriptions/records',
      { method: 'POST', body: JSON.stringify({ ...subPayload, name: 'Auto batch', next_payment: `${shiftDays(warsawToday, 50)} 00:00:00.000Z` }) },
      tokenA,
    )
    assert.equal(autoSub.status, 200)
    const payBatch = pbA.createBatch()
    payBatch.collection('payments').create({
      user: userA.id,
      subscription: autoSub.body.id,
      name: 'Auto batch',
      amount: 100,
      currency: 'EUR',
      paid_on: '2026-12-16 00:00:00.000Z',
      scheduled_for: '2026-12-16 00:00:00.000Z',
    })
    payBatch.collection('subscriptions').update(autoSub.body.id, { next_payment: '2027-01-15 00:00:00.000Z' })
    await payBatch.send()
    const autoAfter = await api(`/api/collections/subscriptions/records/${autoSub.body.id}`, {}, tokenA)
    assert.equal(autoAfter.body.next_payment, '2027-01-15 00:00:00.000Z')

    const blockedPastCreate = await api(
      '/api/collections/subscriptions/records',
      {
        method: 'POST',
        body: JSON.stringify({
          ...subPayload,
          name: 'Blocked past',
          next_payment: `${shiftDays(warsawToday, -1)} 00:00:00.000Z`,
        }),
      },
      tokenA,
    )
    assert.equal(blockedPastCreate.status, 400, JSON.stringify(blockedPastCreate.body))

    const dueSub = await api(
      '/api/collections/subscriptions/records?past_due=generate',
      {
        method: 'POST',
        body: JSON.stringify({
          ...subPayload,
          name: 'Cron due',
          type: 'subscription',
          next_payment: `${warsawToday} 00:00:00.000Z`,
        }),
      },
      tokenA,
    )
    assert.equal(dueSub.status, 200, JSON.stringify(dueSub.body))
    const overdueSub = await api(
      '/api/collections/subscriptions/records?past_due=generate',
      {
        method: 'POST',
        body: JSON.stringify({
          ...subPayload,
          name: 'Cron overdue',
          type: 'subscription',
          next_payment: `${shiftDays(warsawToday, -75)} 00:00:00.000Z`,
        }),
      },
      tokenA,
    )
    assert.equal(overdueSub.status, 200, JSON.stringify(overdueSub.body))

    const endedSub = await api(
      '/api/collections/subscriptions/records?past_due=generate',
      {
        method: 'POST',
        body: JSON.stringify({
          ...subPayload,
          name: 'Cron ended',
          type: 'subscription',
          next_payment: `${warsawToday} 00:00:00.000Z`,
          end_date: `${warsawToday} 00:00:00.000Z`,
        }),
      },
      tokenA,
    )
    assert.equal(endedSub.status, 200, JSON.stringify(endedSub.body))

    const collisionSub = await api(
      '/api/collections/subscriptions/records',
      {
        method: 'POST',
        body: JSON.stringify({
          ...subPayload,
          name: 'Cron collision',
          type: 'invoice',
          next_payment: `${shiftDays(warsawToday, -10)} 00:00:00.000Z`,
        }),
      },
      tokenA,
    )
    assert.equal(collisionSub.status, 200, JSON.stringify(collisionSub.body))
    const collisionPayment = await api(
      '/api/collections/payments/records',
      {
        method: 'POST',
        body: JSON.stringify({
          user: userA.id,
          subscription: collisionSub.body.id,
          name: 'Cron collision',
          amount: 100,
          currency: 'EUR',
          paid_on: `${shiftDays(warsawToday, -10)} 00:00:00.000Z`,
          scheduled_for: `${shiftDays(warsawToday, -10)} 00:00:00.000Z`,
        }),
      },
      tokenA,
    )
    assert.equal(collisionPayment.status, 200, JSON.stringify(collisionPayment.body))
    const blockedTypeChange = await api(
      `/api/collections/subscriptions/records/${collisionSub.body.id}`,
      { method: 'PATCH', body: JSON.stringify({ type: 'subscription' }) },
      tokenA,
    )
    assert.equal(blockedTypeChange.status, 400, JSON.stringify(blockedTypeChange.body))
    const allowedTypeChange = await api(
      `/api/collections/subscriptions/records/${collisionSub.body.id}?past_due=generate`,
      { method: 'PATCH', body: JSON.stringify({ type: 'subscription' }) },
      tokenA,
    )
    assert.equal(allowedTypeChange.status, 200, JSON.stringify(allowedTypeChange.body))

    const cronRun = await api('/api/crons/auto_pay_subscriptions', { method: 'POST' }, admin)
    assert.equal(cronRun.status, 204, JSON.stringify(cronRun.body))
    const dueAfter = await waitFor(async () => {
      const result = await api(`/api/collections/subscriptions/records/${dueSub.body.id}`, {}, tokenA)
      return result.body.next_payment?.slice(0, 10) === shiftDays(warsawToday, 30) ? result : null
    })
    assert.equal(dueAfter.body.next_payment.slice(0, 10), shiftDays(warsawToday, 30))
    const overdueAfter = await api(`/api/collections/subscriptions/records/${overdueSub.body.id}`, {}, tokenA)
    assert.equal(overdueAfter.body.next_payment.slice(0, 10), shiftDays(warsawToday, 15))
    const collisionAfter = await api(`/api/collections/subscriptions/records/${collisionSub.body.id}`, {}, tokenA)
    assert.equal(collisionAfter.body.next_payment.slice(0, 10), shiftDays(warsawToday, 20))
    const paymentsList = await api('/api/collections/payments/records?perPage=200', {}, admin)
    const collisionPayments = paymentsList.body.items.filter((item) => item.subscription === collisionSub.body.id)
    assert.equal(collisionPayments.length, 1)
    assert.equal(collisionPayments[0].scheduled_for.slice(0, 10), shiftDays(warsawToday, -10))
    const duePayments = paymentsList.body.items.filter((item) => item.subscription === dueSub.body.id)
    assert.equal(duePayments.length, 1)
    assert.equal(duePayments[0].paid_on.slice(0, 10), warsawToday)
    assert.equal(duePayments[0].scheduled_for.slice(0, 10), warsawToday)
    const overduePayments = paymentsList.body.items
      .filter((item) => item.subscription === overdueSub.body.id)
      .map((item) => item.scheduled_for.slice(0, 10))
      .sort()
    assert.deepEqual(overduePayments, [-75, -45, -15].map((days) => shiftDays(warsawToday, days)))
    const endedAfter = await api(`/api/collections/subscriptions/records/${endedSub.body.id}`, {}, tokenA)
    assert.equal(endedAfter.body.next_payment, '')
    const endedPayments = paymentsList.body.items.filter((item) => item.subscription === endedSub.body.id)
    assert.equal(endedPayments.length, 1)
    assert.equal(endedPayments[0].scheduled_for.slice(0, 10), warsawToday)

    const payLogs = await api(
      `/api/collections/action_log/records?perPage=50&sort=created&filter=${encodeURIComponent(`entity = "payment_event" && entity_id = "${pay1.body.id}"`)}`,
      {},
      tokenA,
    )
    assert.equal(payLogs.status, 200, JSON.stringify(payLogs.body))
    assert.deepEqual(
      payLogs.body.items.map((item) => item.action),
      ['create', 'update', 'delete'],
    )
    assert.equal(JSON.parse(payLogs.body.items[0].after_json).name, 'Netflix')
    assert.equal(JSON.parse(payLogs.body.items[1].before_json).amount, 100)
    assert.equal(JSON.parse(payLogs.body.items[1].after_json).amount, 150)
    const logsB = await api('/api/collections/action_log/records?perPage=50', {}, tokenB)
    assert.equal(logsB.status, 200)
    assert.ok(logsB.body.items.every((item) => item.user === userB.id))
    const subLogs = await api(
      `/api/collections/action_log/records?perPage=50&sort=-created&filter=${encodeURIComponent(`entity = "payment" && entity_id = "${subA.body.id}"`)}`,
      {},
      tokenA,
    )
    assert.equal(subLogs.status, 200, JSON.stringify(subLogs.body))
    const subLogId = subLogs.body.items[0].id
    const datedLog = await api(
      `/api/collections/action_log/records/${subLogId}`,
      { method: 'PATCH', body: JSON.stringify({ effective_on: '2026-10-07 00:00:00.000Z' }) },
      tokenA,
    )
    assert.equal(datedLog.status, 200, JSON.stringify(datedLog.body))
    assert.equal(datedLog.body.effective_on.slice(0, 10), '2026-10-07')
    const rejectedLogEdit = await api(
      `/api/collections/action_log/records/${subLogId}`,
      { method: 'PATCH', body: JSON.stringify({ after_json: '' }) },
      tokenA,
    )
    assert.ok(rejectedLogEdit.status === 400 || rejectedLogEdit.status === 403)
    const otherUserLogEdit = await api(
      `/api/collections/action_log/records/${subLogId}`,
      { method: 'PATCH', body: JSON.stringify({ effective_on: '2026-10-07 00:00:00.000Z' }) },
      tokenB,
    )
    assert.ok(otherUserLogEdit.status === 403 || otherUserLogEdit.status === 404)
    const payLogsB = await api(
      `/api/collections/action_log/records?perPage=50&filter=${encodeURIComponent(`entity_id = "${pay1.body.id}"`)}`,
      {},
      tokenB,
    )
    assert.equal(payLogsB.status, 200)
    assert.equal(payLogsB.body.items.length, 0)

    const cronAgain = await api('/api/crons/auto_pay_subscriptions', { method: 'POST' }, admin)
    assert.equal(cronAgain.status, 204)
    await wait(500)
    const paymentsAgain = await api('/api/collections/payments/records?perPage=200', {}, admin)
    assert.equal(paymentsAgain.body.items.filter((item) => item.subscription === dueSub.body.id).length, 1)
  } finally {
    server.kill('SIGTERM')
    await wait(500)
    rmSync(dataDir, { recursive: true, force: true })
  }
})
