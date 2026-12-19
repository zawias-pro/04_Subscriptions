import type { Currency, CurrencyRate, Payment, Subscription } from './types.ts'
import { effectiveCycleDays } from './schedule.ts'

export const roundRate = (value: number): number => Math.round(value * 10000) / 10000

export const rateFor = (code: Currency, baseCurrency: Currency, rates: CurrencyRate[]): number | null => {
  if (code === baseCurrency) return 1
  const rate = rates.find((item) => item.code === code)
  if (!rate || !Number.isFinite(rate.rate_to_base) || rate.rate_to_base <= 0) return null
  return rate.rate_to_base
}

export const convertToBase = (amount: number, code: Currency, baseCurrency: Currency, rates: CurrencyRate[]): number | null => {
  const rate = rateFor(code, baseCurrency, rates)
  if (rate === null) return null
  return amount * rate
}

const normalizedCostInBase = (
  subscription: Subscription,
  baseCurrency: Currency,
  rates: CurrencyRate[],
  days: number,
): number | null => {
  const converted = convertToBase(subscription.amount, subscription.currency, baseCurrency, rates)
  if (converted === null) return null
  const cycleDays = effectiveCycleDays(subscription.cycle_days, subscription.anchor)
  return (converted / cycleDays) * days
}

export const totalPaidInBase = (
  payments: Payment[],
  subscriptionId: string,
  baseCurrency: Currency,
  rates: CurrencyRate[],
): number | null => {
  let total = 0
  for (const payment of payments) {
    if (payment.subscription !== subscriptionId) continue
    const converted = convertToBase(payment.amount, payment.currency, baseCurrency, rates)
    if (converted === null) return null
    total += converted
  }
  return total
}

export const monthlyCostInBase = (subscription: Subscription, baseCurrency: Currency, rates: CurrencyRate[]): number | null =>
  normalizedCostInBase(subscription, baseCurrency, rates, 30)

export const annualCostInBase = (subscription: Subscription, baseCurrency: Currency, rates: CurrencyRate[]): number | null =>
  normalizedCostInBase(subscription, baseCurrency, rates, 365)

export const activeMonthlyTotal = (subscriptions: Subscription[], baseCurrency: Currency, rates: CurrencyRate[]): number =>
  subscriptions
    .filter((item) => item.status === 'active')
    .reduce((sum, item) => sum + (monthlyCostInBase(item, baseCurrency, rates) ?? 0), 0)

export const activeAnnualTotal = (subscriptions: Subscription[], baseCurrency: Currency, rates: CurrencyRate[]): number =>
  subscriptions
    .filter((item) => item.status === 'active')
    .reduce((sum, item) => sum + (annualCostInBase(item, baseCurrency, rates) ?? 0), 0)

export const rebaseRates = (
  rates: CurrencyRate[],
  fromBase: Currency,
  toBase: Currency,
): Array<{ code: Currency; rate_to_base: number }> | null => {
  if (fromBase === toBase) {
    return rates.map((rate) => ({ code: rate.code, rate_to_base: rate.rate_to_base }))
  }
  const toBaseRate = rateFor(toBase, fromBase, rates)
  if (toBaseRate === null) return rates.length === 0 ? [] : null
  const byCode = new Map<Currency, number>()
  for (const rate of rates) byCode.set(rate.code, rate.rate_to_base)
  byCode.set(fromBase, 1)
  const result: Array<{ code: Currency; rate_to_base: number }> = []
  for (const [code, rate] of byCode) {
    if (code === toBase) continue
    const rebased = roundRate(rate / toBaseRate)
    if (rebased <= 0) {
      throw new Error(`Kurs ${code} po przeliczeniu na ${toBase} zaokrągla się do zera przy 4 miejscach po przecinku.`)
    }
    result.push({ code, rate_to_base: rebased })
  }
  return result
}

export const formatMoney = (value: number, currency: Currency): string => {
  try {
    return new Intl.NumberFormat('pl-PL', { style: 'currency', currency, useGrouping: 'always' }).format(value)
  } catch {
    const number = new Intl.NumberFormat('pl-PL', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
      useGrouping: 'always',
    }).format(value)
    return `${number} ${currency}`
  }
}

export const usedCurrenciesWithoutRate = (
  subscriptions: Subscription[],
  baseCurrency: Currency,
  rateCodes: Currency[],
): Array<{ code: Currency; names: string[] }> => {
  const known = new Set(rateCodes)
  const used = new Map<Currency, string[]>()
  for (const item of subscriptions) {
    if (item.currency === baseCurrency || known.has(item.currency)) continue
    const names = used.get(item.currency) ?? []
    names.push(item.name)
    used.set(item.currency, names)
  }
  return [...used.entries()].map(([code, names]) => ({ code, names }))
}

export const missingRateCurrencies = (
  subscriptions: Subscription[],
  baseCurrency: Currency,
  rates: CurrencyRate[],
): Currency[] => {
  const missing = new Set<Currency>()
  for (const item of subscriptions) {
    if (item.status !== 'active' || item.currency === baseCurrency) continue
    if (rateFor(item.currency, baseCurrency, rates) === null) missing.add(item.currency)
  }
  return [...missing].sort()
}
