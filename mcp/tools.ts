import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { z } from 'zod'
import type { McpContext } from './auth.ts'
import {
  ACTION_LOG_ENTITIES,
  SUBSCRIPTION_TYPES,
  STATUSES,
  DEFAULT_BASE_CURRENCY,
  isCurrencyCode,
  type ActionLogEntity,
  type CurrencyRate,
  type Subscription,
  type SubscriptionInput,
} from '../src/domain/types.ts'
import {
  addPaymentOperation,
  deletePaymentOperation,
  deleteSubscriptionOperation,
  markPaidOperation,
  revertActionOperation,
  saveSettingsOperation,
  saveSubscriptionOperation,
  updateActionLogEffectiveOnOperation,
  updatePaymentOperation,
  type PastDuePolicy,
} from '../src/domain/operations.ts'
import {
  activeAnnualTotal,
  activeMonthlyTotal,
  convertToBase,
  missingRateCurrencies,
  monthlyCostInBase,
  annualCostInBase,
  rebaseRates,
} from '../src/domain/money.ts'
import {
  daysUntil,
  relativePaymentLabel,
  simulateOccurrences,
  sortUpcoming,
  todayIsoDateInWarsaw,
} from '../src/domain/schedule.ts'
import {
  errorMessage,
  toActionLog,
  toCurrencyRate,
  toPayment,
  toSubscription,
  type ActionLogRecord,
  type PaymentRecord,
  type RateRecord,
  type SubscriptionRecord,
} from '../src/lib/records.ts'

const ok = (data: unknown) => ({
  content: [{ type: 'text' as const, text: JSON.stringify(data, null, 2) }],
})

const fail = (error: unknown) => ({
  isError: true as const,
  content: [{ type: 'text' as const, text: errorMessage(error) }],
})

const loadSubscriptions = async (context: McpContext): Promise<Subscription[]> => {
  const records = await context.client.collection('subscriptions').getFullList<SubscriptionRecord>({ sort: 'name' })
  return records.map(toSubscription)
}

const loadRates = async (context: McpContext): Promise<CurrencyRate[]> => {
  const records = await context.client.collection('currency_rates').getFullList<RateRecord>({ sort: 'code' })
  return records.map(toCurrencyRate)
}

const baseCurrencyOf = (context: McpContext): string => context.user.base_currency ?? DEFAULT_BASE_CURRENCY

const subscriptionRequiredShape = {
  name: z.string().min(1).max(200),
  amount: z.number().finite().min(0.01),
  currency: z.string().regex(/^[A-Z]{3}$/),
  cycle_days: z.number().int().min(1).max(3660),
  anchor: z.string(),
  next_payment: z.string(),
  end_date: z.string().default(''),
  status: z.enum(STATUSES),
  type: z.enum(SUBSCRIPTION_TYPES),
  notes: z.string().max(2000),
  lead_days: z.number().int().min(-1).max(3660),
  estimated: z.boolean(),
}

const subscriptionCreateShape = {
  ...subscriptionRequiredShape,
  anchor: z.string().default(''),
  next_payment: z.string().default(''),
  end_date: z.string().default(''),
  status: z.enum(STATUSES).default('active'),
  type: z.enum(SUBSCRIPTION_TYPES).default('subscription'),
  notes: z.string().max(2000).default(''),
  lead_days: z.number().int().min(-1).max(3660).default(-1),
  estimated: z.boolean().default(false),
}

const paymentRequiredShape = {
  name: z.string().min(1).max(200),
  amount: z.number().finite().min(0.01),
  currency: z.string().regex(/^[A-Z]{3}$/),
  paid_on: z.string().min(1),
  scheduled_for: z.string().min(1),
}

const paymentNotesShape = {
  notes: z.string().max(2000),
}

type SubscriptionToolInput = SubscriptionInput

const pastDueShape = {
  past_due: z.enum(['generate', 'skip']).optional(),
}

const effectiveOnShape = {
  effective_on: z.string().regex(/^$|^\d{4}-\d{2}-\d{2}$/).optional(),
}

type PaymentToolInput = {
  name: string
  amount: number
  currency: string
  paid_on: string
  scheduled_for: string
  notes: string
}

const tool = <Args>(
  server: McpServer,
  name: string,
  config: { title: string; description: string; inputSchema?: z.ZodRawShape },
  handler: (args: Args) => Promise<unknown>,
) => {
  server.registerTool(name, config, async (args) => {
    try {
      return ok(await handler(args as Args))
    } catch (error) {
      return fail(error)
    }
  })
}

export const registerTools = (server: McpServer, context: McpContext): void => {
  tool(server, 'get_summary', {
    title: 'Get summary',
    description: 'Return account base currency, subscription counts and active monthly and annual totals.',
  }, async () => {
    const subscriptions = await loadSubscriptions(context)
    const rates = await loadRates(context)
    const base = baseCurrencyOf(context)
    return {
      base_currency: base,
      subscriptions: subscriptions.length,
      active_subscriptions: subscriptions.filter((item) => item.status === 'active').length,
      monthly_total: activeMonthlyTotal(subscriptions, base, rates),
      annual_total: activeAnnualTotal(subscriptions, base, rates),
      missing_rate_currencies: missingRateCurrencies(subscriptions, base, rates),
    }
  })

  tool(server, 'list_subscriptions', {
    title: 'List subscriptions',
    description: 'List subscriptions, optionally filtered by status or type.',
    inputSchema: {
      status: z.enum(STATUSES).optional(),
      type: z.enum(SUBSCRIPTION_TYPES).optional(),
    },
  }, async (args: { status?: (typeof STATUSES)[number]; type?: (typeof SUBSCRIPTION_TYPES)[number] }) => {
    const subscriptions = await loadSubscriptions(context)
    return {
      subscriptions: subscriptions.filter(
        (item) => (!args.status || item.status === args.status) && (!args.type || item.type === args.type),
      ),
    }
  })

  tool(server, 'get_subscription', {
    title: 'Get subscription',
    description: 'Return one subscription with base currency conversion, monthly and annual costs, and schedule occurrences.',
    inputSchema: { id: z.string().min(1) },
  }, async (args: { id: string }) => {
    const record = await context.client.collection('subscriptions').getOne<SubscriptionRecord>(args.id)
    const subscription = toSubscription(record)
    const rates = await loadRates(context)
    const base = baseCurrencyOf(context)
    const convertedAmount =
      subscription.currency === base
        ? null
        : convertToBase(subscription.amount, subscription.currency, base, rates)
    return {
      subscription,
      details: {
        base_currency: base,
        converted_amount: convertedAmount,
        monthly_cost: monthlyCostInBase(subscription, base, rates),
        annual_cost: annualCostInBase(subscription, base, rates),
        occurrences: subscription.next_payment
          ? simulateOccurrences(
              subscription.next_payment,
              subscription.cycle_days,
              subscription.anchor,
              2,
              6,
              subscription.end_date,
            )
          : [],
      },
    }
  })

  tool(server, 'list_upcoming', {
    title: 'List upcoming payments',
    description: 'List active subscriptions with a next payment date, sorted by the next payment date.',
  }, async () => {
    const subscriptions = await loadSubscriptions(context)
    const today = todayIsoDateInWarsaw()
    return {
      today,
      subscriptions: sortUpcoming(subscriptions).map((item) => {
        const days = daysUntil(item.next_payment, today)
        return { ...item, days_until: days, relative: relativePaymentLabel(days) }
      }),
    }
  })

  tool(server, 'list_payments', {
    title: 'List payments',
    description: 'List every payment event in the payment register, newest first.',
  }, async () => {
    const records = await context.client.collection('payments').getFullList<PaymentRecord>({ sort: '-paid_on' })
    return { payments: records.map(toPayment) }
  })

  tool(server, 'list_rates', {
    title: 'List rates',
    description: 'Return the base currency and all manually stored exchange rates.',
  }, async () => ({
    base_currency: baseCurrencyOf(context),
    rates: await loadRates(context),
  }))

  tool(server, 'create_subscription', {
    title: 'Create subscription',
    description: 'Create a subscription, invoice or annual fee. Anchors are validated and cycle_days is normalized to the effective anchor cycle. lead_days -1 selects the default from the cycle (2/7/14/30 days). end_date is optional; a payment on end_date is still due and later occurrences are not scheduled. An active automatic subscription with a past next_payment requires past_due: "skip" to move the term to the next future occurrence or "generate" to backfill due payments.',
    inputSchema: { ...subscriptionCreateShape, ...pastDueShape, ...effectiveOnShape },
  }, async (args: SubscriptionToolInput & { past_due?: PastDuePolicy; effective_on?: string }) => {
    const { past_due: pastDue, effective_on: effectiveOn, ...input } = args
    const subscription = await saveSubscriptionOperation(
      context.client,
      context.user,
      input,
      undefined,
      pastDue,
      effectiveOn,
    )
    return { subscription }
  })

  tool(server, 'update_subscription', {
    title: 'Update subscription',
    description: 'Replace all editable fields of an existing subscription. Changing type to an active automatic subscription with a past next_payment requires past_due: "skip" to move the term to the next future occurrence or "generate" to backfill due payments. lead_days -1 selects the default from the cycle (2/7/14/30 days). end_date is optional; a payment on end_date is still due and later occurrences are not scheduled.',
    inputSchema: { id: z.string().min(1), ...subscriptionRequiredShape, ...pastDueShape, ...effectiveOnShape },
  }, async (args: SubscriptionToolInput & { id: string; past_due?: PastDuePolicy; effective_on?: string }) => {
    const { id, past_due: pastDue, effective_on: effectiveOn, ...input } = args
    const subscription = await saveSubscriptionOperation(
      context.client,
      context.user,
      input,
      id,
      pastDue,
      effectiveOn,
    )
    return { subscription }
  })

  tool(server, 'delete_subscription', {
    title: 'Delete subscription',
    description: 'Delete a subscription. Payment events linked to it are not removed.',
    inputSchema: { id: z.string().min(1) },
  }, async (args: { id: string }) => {
    await deleteSubscriptionOperation(context.client, args.id)
    return { deleted: true, id: args.id }
  })

  tool(server, 'mark_paid', {
    title: 'Mark subscription paid',
    description: 'Record a payment for an invoice or annual fee and move its next payment date forward. Automatic subscriptions are rejected.',
    inputSchema: { id: z.string().min(1) },
  }, async (args: { id: string }) => {
    const record = await context.client.collection('subscriptions').getOne<SubscriptionRecord>(args.id)
    const result = await markPaidOperation(
      context.client,
      context.user,
      toSubscription(record),
      todayIsoDateInWarsaw(),
    )
    return result
  })

  tool(server, 'add_payment', {
    title: 'Add payment',
    description: 'Add a manual payment event for an invoice, annual fee or other manual subscription type. scheduled_for defaults to the subscription next payment date when omitted. notes is an optional comment explaining exceptions.',
    inputSchema: {
      subscription: z.string().min(1),
      ...paymentRequiredShape,
      notes: paymentNotesShape.notes.default(''),
      scheduled_for: z.string().default(''),
    },
  }, async (args: PaymentToolInput & { subscription: string }) => {
    const record = await context.client.collection('subscriptions').getOne<SubscriptionRecord>(args.subscription)
    const payment = await addPaymentOperation(context.client, context.user, toSubscription(record), {
      name: args.name,
      amount: args.amount,
      currency: args.currency,
      paid_on: args.paid_on,
      scheduled_for: args.scheduled_for,
      notes: args.notes,
    })
    return { payment }
  })

  tool(server, 'update_payment', {
    title: 'Update payment',
    description: 'Edit one payment event without changing its subscription relation or owner. Omitted notes keep the existing comment.',
    inputSchema: { id: z.string().min(1), ...paymentRequiredShape, notes: paymentNotesShape.notes.optional() },
  }, async (args: PaymentToolInput & { id: string; notes?: string }) => {
    const current = await context.client.collection('payments').getOne<PaymentRecord>(args.id)
    const payment = await updatePaymentOperation(context.client, args.id, {
      name: args.name,
      amount: args.amount,
      currency: args.currency,
      paid_on: args.paid_on,
      scheduled_for: args.scheduled_for,
      notes: args.notes ?? toPayment(current).notes,
    })
    return { payment }
  })

  tool(server, 'delete_payment', {
    title: 'Delete payment',
    description: 'Delete one payment event.',
    inputSchema: { id: z.string().min(1) },
  }, async (args: { id: string }) => {
    await deletePaymentOperation(context.client, args.id)
    return { deleted: true, id: args.id }
  })

  tool(server, 'list_action_log', {
    title: 'List action log',
    description: 'List account audit entries, newest first, optionally filtered by entity and record id.',
    inputSchema: {
      limit: z.number().int().min(1).max(200).default(50),
      entity: z.enum(ACTION_LOG_ENTITIES).optional(),
      entity_id: z.string().min(1).optional(),
    },
  }, async (args: { limit: number; entity?: ActionLogEntity; entity_id?: string }) => {
    const filters: string[] = []
    const params: Record<string, string> = {}
    if (args.entity) {
      filters.push('entity = {:entity}')
      params.entity = args.entity
    }
    if (args.entity_id) {
      filters.push('entity_id = {:entityId}')
      params.entityId = args.entity_id
    }
    const filter = filters.length > 0 ? context.client.filter(filters.join(' && '), params) : undefined
    const page = await context.client.collection('action_log').getList<ActionLogRecord>(1, args.limit, {
      sort: '-created',
      ...(filter ? { filter } : {}),
    })
    return { action_log: page.items.map(toActionLog) }
  })

  tool(server, 'set_action_log_effective_on', {
    title: 'Set action log effective date',
    description: 'Set or clear the effective date (YYYY-MM-DD) shown on the subscription payment timeline for one action log entry.',
    inputSchema: {
      id: z.string().min(1),
      effective_on: z.string().regex(/^$|^\d{4}-\d{2}-\d{2}$/),
    },
  }, async (args: { id: string; effective_on: string }) => {
    const action_log = await updateActionLogEffectiveOnOperation(
      context.client,
      args.id,
      args.effective_on,
    )
    return { action_log }
  })

  tool(server, 'revert_action', {
    title: 'Revert action',
    description: 'Revert one action log entry by restoring its previous record snapshot. Refuses when the record changed since that action.',
    inputSchema: { id: z.string().min(1) },
  }, async (args: { id: string }) => {
    const record = await context.client.collection('action_log').getOne<ActionLogRecord>(args.id)
    await revertActionOperation(context.client, context.user, toActionLog(record))
    return { reverted: true, id: args.id }
  })

  tool(server, 'save_rates', {
    title: 'Save exchange rates',
    description: 'Replace all stored exchange rates for the current base currency.',
    inputSchema: {
      rates: z.array(
        z.object({
          code: z.string().regex(/^[A-Z]{3}$/),
          rate_to_base: z.number().finite(),
        }),
      ),
    },
  }, async (args: { rates: Array<{ code: string; rate_to_base: number }> }) => {
    const base = baseCurrencyOf(context)
    const result = await saveSettingsOperation(context.client, context.user, base, args.rates)
    return { base_currency: result.authUser.base_currency ?? base, rates: result.rates }
  })

  tool(server, 'change_base_currency', {
    title: 'Change base currency',
    description: 'Change the account base currency and rebase all stored exchange rates.',
    inputSchema: { base_currency: z.string().regex(/^[A-Z]{3}$/) },
  }, async (args: { base_currency: string }) => {
    if (!isCurrencyCode(args.base_currency)) throw new Error('Niepoprawny kod waluty bazowej.')
    const currentBase = baseCurrencyOf(context)
    const currentRates = await loadRates(context)
    const rebased = rebaseRates(currentRates, currentBase, args.base_currency)
    if (rebased === null) {
      throw new Error(`Nie można przeliczyć kursów na ${args.base_currency}: wpisz najpierw kurs tej waluty.`)
    }
    const result = await saveSettingsOperation(context.client, context.user, args.base_currency, rebased)
    return { base_currency: result.authUser.base_currency ?? args.base_currency, rates: result.rates }
  })
}
