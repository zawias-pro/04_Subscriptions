import type { ActionLogEntry, Currency, Payment, Subscription } from './types.ts'

const DAY_MS = 24 * 60 * 60 * 1000

const parseIsoDate = (value: string): Date => {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
  if (!match) throw new Error(`Niepoprawna data: „${value}”.`)
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  const date = new Date(Date.UTC(year, month - 1, day))
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    throw new Error(`Niepoprawna data: „${value}”.`)
  }
  return date
}

export const isValidIsoDate = (value: string): boolean => {
  try {
    parseIsoDate(value)
    return true
  } catch {
    return false
  }
}

const formatIsoDate = (date: Date): string => date.toISOString().slice(0, 10)

const daysInMonth = (year: number, month: number): number => new Date(Date.UTC(year, month, 0)).getUTCDate()

const addDays = (date: Date, days: number): Date => new Date(date.getTime() + days * DAY_MS)

const addYearsClamped = (date: Date, years: number): Date => {
  const year = date.getUTCFullYear() + years
  const month = date.getUTCMonth() + 1
  return new Date(Date.UTC(year, month - 1, Math.min(date.getUTCDate(), daysInMonth(year, month))))
}

type CalendarKind = 'month' | 'quarter' | 'year'

const periodStart = (date: Date, kind: CalendarKind): Date => {
  const year = date.getUTCFullYear()
  const month = date.getUTCMonth()
  if (kind === 'month') return new Date(Date.UTC(year, month, 1))
  if (kind === 'quarter') return new Date(Date.UTC(year, Math.floor(month / 3) * 3, 1))
  return new Date(Date.UTC(year, 0, 1))
}

const addPeriods = (start: Date, kind: CalendarKind, amount: number): Date => {
  if (kind === 'month') return new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + amount, 1))
  if (kind === 'quarter') return new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + amount * 3, 1))
  return new Date(Date.UTC(start.getUTCFullYear() + amount, 0, 1))
}

const occurrenceForPeriod = (start: Date, kind: CalendarKind, offset: number): Date => {
  if (offset < 0) return addDays(start, offset)
  const raw = addDays(start, offset)
  const end = addDays(addPeriods(start, kind, 1), -1)
  return raw.getTime() > end.getTime() ? end : raw
}

const nextPeriodOccurrence = (date: Date, kind: CalendarKind, offset: number): Date => {
  let cursor = periodStart(date, kind)
  for (let index = 0; index < 1000; index += 1) {
    const occurrence = occurrenceForPeriod(cursor, kind, offset)
    if (occurrence.getTime() > date.getTime()) return occurrence
    cursor = addPeriods(cursor, kind, 1)
  }
  throw new Error('Nie można wyznaczyć kolejnej daty kotwicy.')
}

const previousPeriodOccurrence = (date: Date, kind: CalendarKind, offset: number): Date => {
  let cursor = periodStart(date, kind)
  for (let index = 0; index < 1000; index += 1) {
    const occurrence = occurrenceForPeriod(cursor, kind, offset)
    if (occurrence.getTime() < date.getTime()) return occurrence
    cursor = addPeriods(cursor, kind, -1)
  }
  throw new Error('Nie można wyznaczyć poprzedniej daty kotwicy.')
}

const normalizeAnchor = (anchor: string): string => anchor.trim().toLowerCase()

export type AnchorSpec =
  | { kind: 'cycle' }
  | { kind: 'plusDays'; days: number }
  | { kind: 'month'; offset: number }
  | { kind: 'quarter'; offset: number }
  | { kind: 'year'; offset: number }

const offsetLimit: Record<CalendarKind, { min: number; max: number }> = {
  month: { min: -1, max: 30 },
  quarter: { min: -1, max: 91 },
  year: { min: -1, max: 365 },
}

export const parseAnchor = (anchor: string): AnchorSpec => {
  const value = normalizeAnchor(anchor)
  if (value === '') return { kind: 'cycle' }
  const plusMatch = value.match(/^\+\s*(\d+)\s*dni$/)
  if (plusMatch) {
    const days = Number(plusMatch[1])
    if (!Number.isInteger(days) || days <= 0) throw new Error(`Niepoprawna kotwica daty: „${anchor}”.`)
    return { kind: 'plusDays', days }
  }
  const dayMatch = value.match(/^(?:dzień|dzien)\s+(\d+)$/)
  if (dayMatch) {
    const day = Number(dayMatch[1])
    if (!Number.isInteger(day) || day < 1 || day > 31) throw new Error(`Niepoprawna kotwica daty: „${anchor}”.`)
    return { kind: 'month', offset: day - 1 }
  }
  if (/^koniec kwarta(łu|lu)$/.test(value)) return { kind: 'quarter', offset: -1 }
  const periodMatch = value.match(/^(miesiąc|miesiac|kwartał|kwartal|rok)\s+([+-]?\d+)$/)
  if (periodMatch) {
    const name = periodMatch[1]
    let kind: CalendarKind = 'quarter'
    if (name === 'rok') kind = 'year'
    else if (name === 'miesiąc' || name === 'miesiac') kind = 'month'
    const offset = Number(periodMatch[2])
    const limit = offsetLimit[kind]
    if (!Number.isInteger(offset) || offset < limit.min || offset > limit.max) {
      throw new Error(`Niepoprawna kotwica daty: „${anchor}”.`)
    }
    return { kind, offset }
  }
  throw new Error(`Nieznana kotwica daty: „${anchor}”.`)
}

export const formatAnchor = (spec: AnchorSpec): string => {
  if (spec.kind === 'cycle') return ''
  if (spec.kind === 'plusDays') return `+${spec.days} dni`
  let kindLabel = 'rok'
  if (spec.kind === 'month') kindLabel = 'miesiąc'
  else if (spec.kind === 'quarter') kindLabel = 'kwartał'
  return `${kindLabel} ${spec.offset}`
}

const periodLabel = (kind: CalendarKind, offset: number): string => {
  if (kind === 'month') {
    if (offset === -1) return 'koniec miesiąca'
    if (offset === 0) return 'pierwszy dzień miesiąca'
    return `dzień ${offset + 1} miesiąca`
  }
  if (kind === 'quarter') {
    if (offset === -1) return 'koniec kwartału'
    if (offset === 0) return 'pierwszy dzień kwartału'
    return `${offset} dni od początku kwartału`
  }
  if (offset === -1) return 'koniec roku'
  if (offset === 0) return 'pierwszy dzień roku'
  return `${offset} dni od początku roku`
}

export const anchorLabel = (anchor: string): string => {
  const spec = parseAnchor(anchor)
  if (spec.kind === 'cycle') return ''
  if (spec.kind === 'plusDays') return `+${spec.days} dni`
  return periodLabel(spec.kind, spec.offset)
}

export const isValidAnchor = (anchor: string): boolean => {
  try {
    parseAnchor(anchor)
    return true
  } catch {
    return false
  }
}

export const effectiveCycleDays = (cycleDays: number, anchor: string): number => {
  if (!Number.isInteger(cycleDays) || cycleDays <= 0) {
    throw new Error(`Niepoprawny cykl płatności: ${cycleDays}.`)
  }
  const spec = parseAnchor(anchor)
  if (spec.kind === 'plusDays') return spec.days
  if (spec.kind === 'month') return 30
  if (spec.kind === 'quarter') return 90
  if (spec.kind === 'year') return 365
  return cycleDays
}

export const defaultLeadDays = (cycleDays: number): number => {
  if (cycleDays <= 10) return 2
  if (cycleDays <= 45) return 7
  if (cycleDays <= 200) return 14
  return 30
}

export const effectiveLeadDays = (leadDays: number, cycleDays: number, anchor: string): number => {
  if (leadDays < 0) return defaultLeadDays(effectiveCycleDays(cycleDays, anchor))
  return leadDays
}

export const isDateAlignedWithAnchor = (isoDate: string, anchor: string): boolean => {
  if (!isValidIsoDate(isoDate)) return false
  const date = parseIsoDate(isoDate)
  const spec = parseAnchor(anchor)
  if (spec.kind === 'cycle' || spec.kind === 'plusDays') return true
  const start = periodStart(date, spec.kind)
  if (occurrenceForPeriod(start, spec.kind, spec.offset).getTime() === date.getTime()) return true
  const nextStart = addPeriods(start, spec.kind, 1)
  return occurrenceForPeriod(nextStart, spec.kind, spec.offset).getTime() === date.getTime()
}

export const advanceDate = (isoDate: string, cycleDays: number, anchor: string): string => {
  if (!Number.isInteger(cycleDays) || cycleDays <= 0) {
    throw new Error(`Niepoprawny cykl płatności: ${cycleDays}.`)
  }
  const date = parseIsoDate(isoDate)
  const spec = parseAnchor(anchor)
  if (spec.kind === 'plusDays') return formatIsoDate(addDays(date, spec.days))
  if (spec.kind === 'month' || spec.kind === 'quarter' || spec.kind === 'year') {
    return formatIsoDate(nextPeriodOccurrence(date, spec.kind, spec.offset))
  }
  if (cycleDays === 365) return formatIsoDate(addYearsClamped(date, 1))
  return formatIsoDate(addDays(date, cycleDays))
}

export const previousDate = (isoDate: string, cycleDays: number, anchor: string): string => {
  if (!Number.isInteger(cycleDays) || cycleDays <= 0) {
    throw new Error(`Niepoprawny cykl płatności: ${cycleDays}.`)
  }
  const date = parseIsoDate(isoDate)
  const spec = parseAnchor(anchor)
  if (spec.kind === 'plusDays') return formatIsoDate(addDays(date, -spec.days))
  if (spec.kind === 'month' || spec.kind === 'quarter' || spec.kind === 'year') {
    return formatIsoDate(previousPeriodOccurrence(date, spec.kind, spec.offset))
  }
  if (cycleDays === 365) return formatIsoDate(addYearsClamped(date, -1))
  return formatIsoDate(addDays(date, -cycleDays))
}

export const nextPaymentAfterPaid = (
  isoDate: string,
  cycleDays: number,
  anchor: string,
  todayIso: string,
  endDate = '',
): { nextPayment: string; skipped: number } => {
  parseIsoDate(todayIso)
  if (endDate !== '') parseIsoDate(endDate)
  let nextPayment = advanceDate(isoDate, cycleDays, anchor)
  let skipped = 0
  for (;;) {
    if (endDate !== '' && nextPayment > endDate) return { nextPayment: '', skipped }
    if (daysUntil(nextPayment, todayIso) > 0) return { nextPayment, skipped }
    nextPayment = advanceDate(nextPayment, cycleDays, anchor)
    skipped += 1
    if (skipped > 10000) throw new Error('Nie można wyznaczyć kolejnego terminu płatności.')
  }
}

export type PaymentOccurrence = {
  offset: number
  date: string
}

export const simulateOccurrences = (
  isoDate: string,
  cycleDays: number,
  anchor: string,
  back = 2,
  forward = 6,
  endDate = '',
): PaymentOccurrence[] => {
  if (endDate !== '') parseIsoDate(endDate)
  const before: PaymentOccurrence[] = []
  let cursor = isoDate
  for (let index = 1; index <= back; index++) {
    cursor = previousDate(cursor, cycleDays, anchor)
    before.unshift({ offset: -index, date: cursor })
  }
  const after: PaymentOccurrence[] = []
  cursor = isoDate
  for (let index = 1; index <= forward; index++) {
    cursor = advanceDate(cursor, cycleDays, anchor)
    if (endDate !== '' && cursor > endDate) break
    after.push({ offset: index, date: cursor })
  }
  return [...before, { offset: 0, date: isoDate }, ...after]
}

export const todayIsoDate = (now: Date = new Date()): string => {
  const year = now.getFullYear()
  const month = String(now.getMonth() + 1).padStart(2, '0')
  const day = String(now.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

export const todayIsoDateInWarsaw = (now: Date = new Date()): string => {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Europe/Warsaw',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now)
  const value = (type: string): string => parts.find((part) => part.type === type)?.value ?? ''
  return `${value('year')}-${value('month')}-${value('day')}`
}

export const daysUntil = (isoDate: string, todayIso: string): number =>
  Math.round((parseIsoDate(isoDate).getTime() - parseIsoDate(todayIso).getTime()) / DAY_MS)

export const subtractDays = (isoDate: string, days: number): string =>
  formatIsoDate(addDays(parseIsoDate(isoDate), -days))

export const relativePaymentLabel = (days: number): string => {
  if (days === 0) return 'dziś'
  if (days === 1) return 'jutro'
  if (days < 0) return `${-days} ${-days === 1 ? 'dzień' : 'dni'} po terminie`
  return `za ${days} ${days === 1 ? 'dzień' : 'dni'}`
}

export const cycleLabel = (cycleDays: number, anchor: string): string => {
  const spec = parseAnchor(anchor)
  if (spec.kind === 'plusDays') return `co ${spec.days} dni`
  if (spec.kind === 'month') return 'co miesiąc'
  if (spec.kind === 'quarter') return 'co kwartał'
  if (spec.kind === 'year') return 'co rok'
  return cycleDays === 365 ? 'co rok' : `co ${cycleDays} dni`
}

export type ForecastPrice = {
  amount: number
  currency: Currency
  estimated: boolean
}

export type PaymentForecastMismatch = {
  day: boolean
  amount: boolean
  forecast: ForecastPrice | null
}

const forecastPrice = (item: Subscription): ForecastPrice => ({
  amount: item.amount,
  currency: item.currency,
  estimated: item.estimated,
})

const actionLogEffectiveDate = (entry: ActionLogEntry): string =>
  entry.effective_on || entry.created.slice(0, 10)

const isPriceChange = (entry: ActionLogEntry): boolean => {
  if (entry.entity !== 'payment' || entry.action !== 'update' || !entry.before || !entry.after) return false
  const before = entry.before as Subscription
  const after = entry.after as Subscription
  return (
    before.amount !== after.amount ||
    before.currency !== after.currency ||
    before.estimated !== after.estimated
  )
}

export const subscriptionForecastAt = (
  subscription: Subscription,
  logs: ActionLogEntry[],
  date: string,
): ForecastPrice => {
  const changes = logs
    .filter((entry) => entry.entity_id === subscription.id && isPriceChange(entry))
    .sort(
      (left, right) =>
        actionLogEffectiveDate(left).localeCompare(actionLogEffectiveDate(right)) ||
        left.created.localeCompare(right.created),
    )
  if (changes.length === 0) return forecastPrice(subscription)
  let price = forecastPrice(changes[0].before as Subscription)
  for (const change of changes) {
    if (actionLogEffectiveDate(change) > date) break
    price = forecastPrice(change.after as Subscription)
  }
  if (actionLogEffectiveDate(changes[changes.length - 1]) <= date) return forecastPrice(subscription)
  return price
}

export const paymentForecastMismatch = (
  payment: Payment,
  subscription: Subscription | undefined,
  logs: ActionLogEntry[] = [],
): PaymentForecastMismatch => {
  if (!subscription) return { day: false, amount: false, forecast: null }
  const day = payment.paid_on > payment.scheduled_for
  const forecast = subscriptionForecastAt(subscription, logs, payment.paid_on)
  const difference = Math.abs(payment.amount - forecast.amount)
  const amountDiffers = forecast.estimated
    ? difference > forecast.amount * 0.1
    : difference > 0.005
  const amount = payment.currency !== forecast.currency || amountDiffers
  return { day, amount, forecast }
}

export const sortUpcoming = (subscriptions: Subscription[]): Subscription[] =>
  subscriptions
    .filter((item) => item.status === 'active' && item.next_payment !== '')
    .slice()
    .sort((left, right) => left.next_payment.localeCompare(right.next_payment) || left.name.localeCompare(right.name, 'pl'))
