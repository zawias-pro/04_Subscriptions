import type { Currency, CurrencyRate, Payment, Subscription } from './types.ts'
import { STATUS_LABELS, TYPE_LABELS } from './types.ts'
import { convertToBase, totalPaidInBase } from './money.ts'
import { effectiveCycleDays } from './schedule.ts'

export type RegisterSortKey = 'name' | 'amount' | 'total' | 'cycle' | 'next_payment' | 'status' | 'type'
export type SortDirection = 'asc' | 'desc'
export type RegisterSort = { key: RegisterSortKey; direction: SortDirection }

export const REGISTER_SORT_STORAGE_KEY = '04-subscriptions:register-sort'
export const DEFAULT_REGISTER_SORT: RegisterSort = { key: 'name', direction: 'asc' }
const REGISTER_SORT_KEYS: RegisterSortKey[] = ['name', 'amount', 'total', 'cycle', 'next_payment', 'status', 'type']

export const parseRegisterSort = (raw: string | null): RegisterSort => {
  if (!raw) return DEFAULT_REGISTER_SORT
  try {
    const value = JSON.parse(raw) as Partial<RegisterSort>
    if (
      value &&
      typeof value.key === 'string' &&
      REGISTER_SORT_KEYS.includes(value.key as RegisterSortKey) &&
      (value.direction === 'asc' || value.direction === 'desc')
    ) {
      return { key: value.key as RegisterSortKey, direction: value.direction }
    }
  } catch {
    // corrupted storage falls back to the default sort
  }
  return DEFAULT_REGISTER_SORT
}

const collator = new Intl.Collator('pl', { sensitivity: 'base' })

const compareText = (left: string, right: string, direction: SortDirection): number => {
  const result = collator.compare(left, right)
  return direction === 'asc' ? result : -result
}

const compareOptional = <T>(
  left: T | null,
  right: T | null,
  direction: SortDirection,
  compare: (a: T, b: T) => number,
): number => {
  if (left === null && right === null) return 0
  if (left === null) return 1
  if (right === null) return -1
  const result = compare(left, right)
  return direction === 'asc' ? result : -result
}

export const sortRegister = (
  items: Subscription[],
  sort: RegisterSort,
  baseCurrency: Currency,
  rates: CurrencyRate[],
  payments: Payment[] = [],
): Subscription[] =>
  items.slice().sort((left, right) => {
    let primary = 0
    if (sort.key === 'name') {
      primary = compareText(left.name, right.name, sort.direction)
    } else if (sort.key === 'amount') {
      primary = compareOptional(
        convertToBase(left.amount, left.currency, baseCurrency, rates),
        convertToBase(right.amount, right.currency, baseCurrency, rates),
        sort.direction,
        (a, b) => a - b,
      )
    } else if (sort.key === 'total') {
      primary = compareOptional(
        totalPaidInBase(payments, left.id, baseCurrency, rates),
        totalPaidInBase(payments, right.id, baseCurrency, rates),
        sort.direction,
        (a, b) => a - b,
      )
    } else if (sort.key === 'cycle') {
      primary = compareOptional(
        effectiveCycleDays(left.cycle_days, left.anchor),
        effectiveCycleDays(right.cycle_days, right.anchor),
        sort.direction,
        (a, b) => a - b,
      )
    } else if (sort.key === 'next_payment') {
      primary = compareOptional(
        left.next_payment === '' ? null : left.next_payment,
        right.next_payment === '' ? null : right.next_payment,
        sort.direction,
        (a, b) => a.localeCompare(b),
      )
    } else if (sort.key === 'status') {
      primary = compareText(STATUS_LABELS[left.status], STATUS_LABELS[right.status], sort.direction)
    } else {
      primary = compareText(TYPE_LABELS[left.type], TYPE_LABELS[right.type], sort.direction)
    }
    if (primary !== 0) return primary
    return compareText(left.name, right.name, 'asc') || left.id.localeCompare(right.id)
  })
