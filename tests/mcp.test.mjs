import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'

const binary = process.env.POCKETBASE_BIN
const root = dirname(dirname(fileURLToPath(import.meta.url)))

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const waitForHttp = async (url, timeoutMs = 10000) => {
  const started = Date.now()
  while (Date.now() - started < timeoutMs) {
    try {
      const response = await fetch(url)
      if (response.ok) return true
    } catch {}
    await wait(100)
  }
  throw new Error(`Timed out waiting for ${url}`)
}

test('remote MCP authenticates with a personal token and exposes account actions', { skip: !binary }, async () => {
  const dataDir = mkdtempSync(join(tmpdir(), 'subscriptions-mcp-'))
  const pbPort = 19200 + Math.floor(Math.random() * 1000)
  const mcpPort = 20200 + Math.floor(Math.random() * 1000)
  const base = `http://127.0.0.1:${pbPort}`
  const mcpBase = `http://127.0.0.1:${mcpPort}`
  const superuser = spawnSync(
    binary,
    ['superuser', 'upsert', 'admin@example.com', 'strong-admin-pass', '--dir', dataDir],
    { encoding: 'utf8' },
  )
  assert.equal(superuser.status, 0, superuser.stderr || superuser.stdout)

  const pbServer = spawn(
    binary,
    [
      'serve',
      `--http=127.0.0.1:${pbPort}`,
      `--dir=${dataDir}`,
      `--migrationsDir=${join(root, 'pb_migrations')}`,
      `--hooksDir=${join(root, 'pb_hooks')}`,
    ],
    { stdio: ['ignore', 'pipe', 'pipe'] },
  )
  let pbLogs = ''
  pbServer.stdout.on('data', (chunk) => (pbLogs += chunk))
  pbServer.stderr.on('data', (chunk) => (pbLogs += chunk))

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

  let mcpServer
  let client
  try {
    await waitForHttp(`${base}/api/health`).catch((error) => {
      throw new Error(`${error.message}\n${pbLogs}`)
    })
    const adminAuth = await api('/api/collections/_superusers/auth-with-password', {
      method: 'POST',
      body: JSON.stringify({ identity: 'admin@example.com', password: 'strong-admin-pass' }),
    })
    assert.equal(adminAuth.status, 200, JSON.stringify(adminAuth.body))
    const adminToken = adminAuth.body.token
    const createUser = await api(
      '/api/collections/users/records',
      {
        method: 'POST',
        body: JSON.stringify({
          email: 'mcp@example.com',
          password: 'user-pass-1234',
          passwordConfirm: 'user-pass-1234',
          base_currency: 'EUR',
        }),
      },
      adminToken,
    )
    assert.equal(createUser.status, 200, JSON.stringify(createUser.body))
    const userAuth = await api('/api/collections/users/auth-with-password', {
      method: 'POST',
      body: JSON.stringify({ identity: 'mcp@example.com', password: 'user-pass-1234' }),
    })
    assert.equal(userAuth.status, 200, JSON.stringify(userAuth.body))
    const userToken = userAuth.body.token
    const createdToken = await api(
      '/api/subscriptions/tokens',
      { method: 'POST', body: JSON.stringify({ name: 'Integration MCP' }) },
      userToken,
    )
    assert.equal(createdToken.status, 201, JSON.stringify(createdToken.body))
    const apiToken = createdToken.body.token

    mcpServer = spawn(process.execPath, [join(root, 'mcp', 'server.ts')], {
      env: {
        ...process.env,
        POCKETBASE_URL: base,
        PORT: String(mcpPort),
        APP_VERSION: 'test',
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    let mcpLogs = ''
    mcpServer.stdout.on('data', (chunk) => (mcpLogs += chunk))
    mcpServer.stderr.on('data', (chunk) => (mcpLogs += chunk))
    await waitForHttp(`${mcpBase}/health`)

    const unauth = await fetch(`${mcpBase}/mcp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: {} }),
    })
    assert.equal(unauth.status, 401)

    client = new Client({ name: 'mcp-test', version: '1.0.0' })
    const transport = new StreamableHTTPClientTransport(new URL(`${mcpBase}/mcp`), {
      requestInit: { headers: { Authorization: `Bearer ${apiToken}` } },
    })
    await client.connect(transport)
    const listed = await client.listTools()
    const toolNames = listed.tools.map((item) => item.name).sort()
    assert.deepEqual(toolNames, [
      'add_payment',
      'change_base_currency',
      'create_subscription',
      'delete_payment',
      'delete_subscription',
      'get_subscription',
      'get_summary',
      'list_action_log',
      'list_payments',
      'list_rates',
      'list_subscriptions',
      'list_upcoming',
      'mark_paid',
      'revert_action',
      'save_rates',
      'set_action_log_effective_on',
      'update_payment',
      'update_subscription',
    ])

    const callTool = async (name, args = {}) => {
      const result = await client.callTool({ name, arguments: args })
      const text = result.content?.find((item) => item.type === 'text')?.text ?? ''
      if (result.isError) return { isError: true, text }
      return { isError: false, data: JSON.parse(text) }
    }

    const warsawToday = new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/Warsaw' })
    const shiftDays = (iso, days) => {
      const date = new Date(`${iso}T00:00:00.000Z`)
      date.setUTCDate(date.getUTCDate() + days)
      return date.toISOString().slice(0, 10)
    }
    const futureFirst = shiftDays(warsawToday, 20)
    const futureSecond = shiftDays(warsawToday, 45)

    const createdSub = await callTool('create_subscription', {
      name: 'Netflix',
      amount: 50,
      currency: 'PLN',
      cycle_days: 30,
      anchor: '',
      next_payment: futureFirst,
      status: 'active',
      type: 'subscription',
      notes: '',
      lead_days: 7,
      estimated: false,
    })
    assert.equal(createdSub.isError, false, createdSub.text)
    assert.equal(createdSub.data.subscription.name, 'Netflix')
    assert.equal(createdSub.data.subscription.next_payment, futureFirst)

    const createdLog = await callTool('list_action_log', {
      entity: 'payment',
      entity_id: createdSub.data.subscription.id,
    })
    assert.equal(createdLog.isError, false, createdLog.text)
    assert.equal(createdLog.data.action_log.length, 1)
    assert.equal(createdLog.data.action_log[0].action, 'create')
    assert.equal(createdLog.data.action_log[0].before, null)
    assert.equal(createdLog.data.action_log[0].after.name, 'Netflix')

    const changedSub = await callTool('update_subscription', {
      id: createdSub.data.subscription.id,
      name: 'Netflix',
      amount: 70,
      currency: 'PLN',
      cycle_days: 30,
      anchor: '',
      next_payment: futureFirst,
      status: 'active',
      type: 'subscription',
      notes: '',
      lead_days: 7,
      estimated: false,
      effective_on: '2026-10-07',
    })
    assert.equal(changedSub.isError, false, changedSub.text)
    assert.equal(changedSub.data.subscription.amount, 70)
    const changedLogs = await callTool('list_action_log', {
      entity: 'payment',
      entity_id: createdSub.data.subscription.id,
    })
    assert.equal(changedLogs.isError, false, changedLogs.text)
    assert.equal(changedLogs.data.action_log[0].action, 'update')
    assert.equal(changedLogs.data.action_log[0].before.amount, 50)
    assert.equal(changedLogs.data.action_log[0].after.amount, 70)
    assert.equal(changedLogs.data.action_log[0].effective_on, '2026-10-07')
    const datedLog = await callTool('set_action_log_effective_on', {
      id: changedLogs.data.action_log[0].id,
      effective_on: '2026-10-01',
    })
    assert.equal(datedLog.isError, false, datedLog.text)
    assert.equal(datedLog.data.action_log.effective_on, '2026-10-01')
    const revertedChange = await callTool('revert_action', { id: changedLogs.data.action_log[0].id })
    assert.equal(revertedChange.isError, false, revertedChange.text)
    const revertedSub = await callTool('get_subscription', { id: createdSub.data.subscription.id })
    assert.equal(revertedSub.isError, false, revertedSub.text)
    assert.equal(revertedSub.data.subscription.amount, 50)
    const staleRevert = await callTool('revert_action', { id: changedLogs.data.action_log[0].id })
    assert.equal(staleRevert.isError, true)
    assert.match(staleRevert.text, /zmienił się/)

    const createdInvoice = await callTool('create_subscription', {
      name: 'Faktura',
      amount: 120,
      currency: 'PLN',
      cycle_days: 30,
      next_payment: futureSecond,
      end_date: shiftDays(warsawToday, 100),
      type: 'invoice',
    })
    assert.equal(createdInvoice.isError, false, createdInvoice.text)
    assert.equal(createdInvoice.data.subscription.anchor, '')
    assert.equal(createdInvoice.data.subscription.end_date, shiftDays(warsawToday, 100))
    assert.equal(createdInvoice.data.subscription.status, 'active')
    assert.equal(createdInvoice.data.subscription.lead_days, -1)
    const invoiceId = createdInvoice.data.subscription.id

    const automaticPaid = await callTool('mark_paid', { id: createdSub.data.subscription.id })
    assert.equal(automaticPaid.isError, true)
    assert.match(automaticPaid.text, /automatycznie/)

    const manualPaid = await callTool('mark_paid', { id: invoiceId })
    assert.equal(manualPaid.isError, false, manualPaid.text)
    assert.equal(manualPaid.data.skipped, 0)
    assert.ok(manualPaid.data.nextPayment > futureSecond)

    const addedPayment = await callTool('add_payment', {
      subscription: invoiceId,
      name: 'Faktura',
      amount: 120,
      currency: 'PLN',
      paid_on: '2026-12-17',
      notes: 'Pierwszy komentarz',
    })
    assert.equal(addedPayment.isError, false, addedPayment.text)
    assert.equal(addedPayment.data.payment.scheduled_for, manualPaid.data.nextPayment)
    assert.equal(addedPayment.data.payment.notes, 'Pierwszy komentarz')
    const paymentId = addedPayment.data.payment.id

    const updatedPayment = await callTool('update_payment', {
      id: paymentId,
      name: 'Faktura korekta',
      amount: 130,
      currency: 'PLN',
      paid_on: warsawToday,
      scheduled_for: shiftDays(warsawToday, 120),
      notes: 'Korekta kwoty',
    })
    assert.equal(updatedPayment.isError, false, updatedPayment.text)
    assert.equal(updatedPayment.data.payment.amount, 130)
    assert.equal(updatedPayment.data.payment.notes, 'Korekta kwoty')

    const payments = await callTool('list_payments')
    assert.equal(payments.isError, false, payments.text)
    assert.equal(payments.data.payments.length, 2)

    const savedRates = await callTool('save_rates', {
      rates: [
        { code: 'PLN', rate_to_base: 0.25 },
        { code: 'USD', rate_to_base: 0.9 },
      ],
    })
    assert.equal(savedRates.isError, false, savedRates.text)
    assert.equal(savedRates.data.base_currency, 'EUR')

    const changedBase = await callTool('change_base_currency', { base_currency: 'PLN' })
    assert.equal(changedBase.isError, false, changedBase.text)
    assert.equal(changedBase.data.base_currency, 'PLN')
    const rates = new Map(changedBase.data.rates.map((item) => [item.code, item.rate_to_base]))
    assert.equal(rates.get('EUR'), 4)
    assert.equal(rates.get('USD'), 3.6)

    const summary = await callTool('get_summary')
    assert.equal(summary.isError, false, summary.text)
    assert.equal(summary.data.base_currency, 'PLN')
    assert.equal(summary.data.subscriptions, 2)

    const pastInvoice = await callTool('update_subscription', {
      id: invoiceId,
      name: 'Faktura',
      amount: 120,
      currency: 'PLN',
      cycle_days: 30,
      anchor: '',
      next_payment: shiftDays(warsawToday, -5),
      status: 'active',
      type: 'invoice',
      notes: '',
      lead_days: 7,
      estimated: false,
    })
    assert.equal(pastInvoice.isError, false, pastInvoice.text)
    const blockedSwitch = await callTool('update_subscription', {
      id: invoiceId,
      name: 'Faktura',
      amount: 120,
      currency: 'PLN',
      cycle_days: 30,
      anchor: '',
      next_payment: shiftDays(warsawToday, -5),
      status: 'active',
      type: 'subscription',
      notes: '',
      lead_days: 7,
      estimated: false,
    })
    assert.equal(blockedSwitch.isError, true)
    assert.match(blockedSwitch.text, /past_due/)
    const skippedSwitch = await callTool('update_subscription', {
      id: invoiceId,
      name: 'Faktura',
      amount: 120,
      currency: 'PLN',
      cycle_days: 30,
      anchor: '',
      next_payment: shiftDays(warsawToday, -5),
      status: 'active',
      type: 'subscription',
      notes: '',
      lead_days: 7,
      estimated: false,
      past_due: 'skip',
    })
    assert.equal(skippedSwitch.isError, false, skippedSwitch.text)
    assert.equal(skippedSwitch.data.subscription.type, 'subscription')
    assert.ok(skippedSwitch.data.subscription.next_payment > warsawToday)

    const deletedPayment = await callTool('delete_payment', { id: paymentId })
    assert.equal(deletedPayment.isError, false, deletedPayment.text)
    const deletedPaymentLogs = await callTool('list_action_log', {
      entity: 'payment_event',
      entity_id: paymentId,
    })
    assert.equal(deletedPaymentLogs.isError, false, deletedPaymentLogs.text)
    const deleteEntry = deletedPaymentLogs.data.action_log.find((item) => item.action === 'delete')
    assert.ok(deleteEntry)
    const restoredPayment = await callTool('revert_action', { id: deleteEntry.id })
    assert.equal(restoredPayment.isError, false, restoredPayment.text)
    const restoredPayments = await callTool('list_payments')
    assert.equal(restoredPayments.isError, false, restoredPayments.text)
    const restored = restoredPayments.data.payments.find((item) => item.id === paymentId)
    assert.ok(restored)
    assert.equal(restored.notes, 'Korekta kwoty')

    const deletedSub = await callTool('delete_subscription', { id: createdSub.data.subscription.id })
    assert.equal(deletedSub.isError, false, deletedSub.text)

    const afterDelete = await callTool('list_subscriptions')
    assert.equal(afterDelete.isError, false, afterDelete.text)
    assert.equal(afterDelete.data.subscriptions.length, 1)
    assert.equal(afterDelete.data.subscriptions[0].name, 'Faktura')
    assert.ok(mcpLogs.includes('listening'), mcpLogs)
  } finally {
    if (client) await client.close().catch(() => {})
    if (mcpServer) mcpServer.kill('SIGTERM')
    pbServer.kill('SIGTERM')
    await wait(500)
    rmSync(dataDir, { recursive: true, force: true })
  }
})
