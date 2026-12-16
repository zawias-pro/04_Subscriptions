import { CURRENCIES, type Currency, type CurrencyRate, type Subscription } from './types.ts'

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

export const monthlyCostInBase = (subscription: Subscription, baseCurrency: Currency, rates: CurrencyRate[]): number | null => {
  const converted = convertToBase(subscription.amount, subscription.currency, baseCurrency, rates)
  if (converted === null || subscription.cycle_days <= 0) return null
  return (converted / subscription.cycle_days) * 30
}

export const activeMonthlyTotal = (subscriptions: Subscription[], baseCurrency: Currency, rates: CurrencyRate[]): number =>
  subscriptions
    .filter((item) => item.status === 'active')
    .reduce((sum, item) => sum + (monthlyCostInBase(item, baseCurrency, rates) ?? 0), 0)

export const formatMoney = (value: number, currency: Currency): string =>
  new Intl.NumberFormat('pl-PL', { style: 'currency', currency }).format(value)

export const missingRateCurrencies = (
  subscriptions: Subscription[],
  baseCurrency: Currency,
  rates: CurrencyRate[],
): Currency[] =>
  CURRENCIES.filter(
    (code) =>
      code !== baseCurrency &&
      subscriptions.some((item) => item.status === 'active' && item.currency === code) &&
      rateFor(code, baseCurrency, rates) === null,
  )
