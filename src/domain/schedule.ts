import type { Subscription } from './types.ts'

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

const nextDayOfMonth = (date: Date, day: number): Date => {
  let year = date.getUTCFullYear()
  let month = date.getUTCMonth() + 1
  const candidate = new Date(Date.UTC(year, month - 1, Math.min(day, daysInMonth(year, month))))
  if (candidate.getTime() <= date.getTime()) {
    month += 1
    if (month > 12) {
      year += 1
      month = 1
    }
    return new Date(Date.UTC(year, month - 1, Math.min(day, daysInMonth(year, month))))
  }
  return candidate
}

const nextQuarterEnd = (date: Date): Date => {
  const quarter = Math.floor(date.getUTCMonth() / 3) + 1
  const month = quarter * 3
  const candidate = new Date(Date.UTC(date.getUTCFullYear(), month, 0))
  if (candidate.getTime() > date.getTime()) return candidate
  if (quarter === 4) return new Date(Date.UTC(date.getUTCFullYear() + 1, 3, 0))
  return new Date(Date.UTC(date.getUTCFullYear(), (quarter + 1) * 3, 0))
}

const previousDayOfMonth = (date: Date, day: number): Date => {
  let year = date.getUTCFullYear()
  let month = date.getUTCMonth() + 1
  const make = (y: number, m: number): Date =>
    new Date(Date.UTC(y, m - 1, Math.min(day, daysInMonth(y, m))))
  let candidate = make(year, month)
  if (candidate.getTime() >= date.getTime()) {
    month -= 1
    if (month < 1) {
      year -= 1
      month = 12
    }
    candidate = make(year, month)
  }
  return candidate
}

const previousQuarterEnd = (date: Date): Date => {
  const quarter = Math.floor(date.getUTCMonth() / 3) + 1
  const month = quarter * 3
  const candidate = new Date(Date.UTC(date.getUTCFullYear(), month, 0))
  if (candidate.getTime() < date.getTime()) return candidate
  if (quarter === 1) return new Date(Date.UTC(date.getUTCFullYear() - 1, 12, 0))
  return new Date(Date.UTC(date.getUTCFullYear(), (quarter - 1) * 3, 0))
}

const normalizeAnchor = (anchor: string): string => anchor.trim().toLowerCase()

export type AnchorSpec =
  | { kind: 'cycle' }
  | { kind: 'plusDays'; days: number }
  | { kind: 'dayOfMonth'; day: number }
  | { kind: 'quarterEnd' }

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
    return { kind: 'dayOfMonth', day }
  }
  if (/^koniec kwarta(łu|lu)$/.test(value)) return { kind: 'quarterEnd' }
  throw new Error(`Nieznana kotwica daty: „${anchor}”.`)
}

export const formatAnchor = (spec: AnchorSpec): string => {
  if (spec.kind === 'cycle') return ''
  if (spec.kind === 'plusDays') return `+${spec.days} dni`
  if (spec.kind === 'dayOfMonth') return `dzień ${spec.day}`
  return 'koniec kwartału'
}

export const anchorLabel = (anchor: string): string => {
  const spec = parseAnchor(anchor)
  if (spec.kind === 'cycle') return ''
  if (spec.kind === 'plusDays') return `+${spec.days} dni`
  if (spec.kind === 'dayOfMonth') return `dzień ${spec.day} miesiąca`
  return 'koniec kwartału'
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
  if (spec.kind === 'dayOfMonth') return 30
  if (spec.kind === 'quarterEnd') return 90
  return cycleDays
}

export const isDateAlignedWithAnchor = (isoDate: string, anchor: string): boolean => {
  if (!isValidIsoDate(isoDate)) return false
  const date = parseIsoDate(isoDate)
  const spec = parseAnchor(anchor)
  if (spec.kind === 'dayOfMonth') {
    const year = date.getUTCFullYear()
    const month = date.getUTCMonth() + 1
    return date.getUTCDate() === Math.min(spec.day, daysInMonth(year, month))
  }
  if (spec.kind === 'quarterEnd') {
    const month = date.getUTCMonth() + 1
    return month % 3 === 0 && date.getUTCDate() === daysInMonth(date.getUTCFullYear(), month)
  }
  return true
}

export const advanceDate = (isoDate: string, cycleDays: number, anchor: string): string => {
  if (!Number.isInteger(cycleDays) || cycleDays <= 0) {
    throw new Error(`Niepoprawny cykl płatności: ${cycleDays}.`)
  }
  const date = parseIsoDate(isoDate)
  const spec = parseAnchor(anchor)
  if (spec.kind === 'plusDays') return formatIsoDate(addDays(date, spec.days))
  if (spec.kind === 'dayOfMonth') return formatIsoDate(nextDayOfMonth(date, spec.day))
  if (spec.kind === 'quarterEnd') return formatIsoDate(nextQuarterEnd(date))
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
  if (spec.kind === 'dayOfMonth') return formatIsoDate(previousDayOfMonth(date, spec.day))
  if (spec.kind === 'quarterEnd') return formatIsoDate(previousQuarterEnd(date))
  if (cycleDays === 365) return formatIsoDate(addYearsClamped(date, -1))
  return formatIsoDate(addDays(date, -cycleDays))
}

export const nextPaymentAfterPaid = (
  isoDate: string,
  cycleDays: number,
  anchor: string,
  todayIso: string,
): { nextPayment: string; skipped: number } => {
  parseIsoDate(todayIso)
  let nextPayment = advanceDate(isoDate, cycleDays, anchor)
  let skipped = 0
  while (daysUntil(nextPayment, todayIso) <= 0) {
    nextPayment = advanceDate(nextPayment, cycleDays, anchor)
    skipped += 1
    if (skipped > 10000) throw new Error('Nie można wyznaczyć kolejnego terminu płatności.')
  }
  return { nextPayment, skipped }
}

export const duePaymentOccurrences = (
  isoDate: string,
  cycleDays: number,
  anchor: string,
  todayIso: string,
): { occurrences: string[]; nextPayment: string } => {
  parseIsoDate(todayIso)
  let cursor = isoDate
  parseIsoDate(cursor)
  const occurrences: string[] = []
  while (daysUntil(cursor, todayIso) <= 0) {
    occurrences.push(cursor)
    cursor = advanceDate(cursor, cycleDays, anchor)
    if (occurrences.length > 1000) throw new Error('Nie można wyznaczyć kolejnych terminów płatności.')
  }
  return { occurrences, nextPayment: cursor }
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
): PaymentOccurrence[] => {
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
  if (spec.kind === 'dayOfMonth') return 'co miesiąc'
  if (spec.kind === 'quarterEnd') return 'co kwartał'
  return cycleDays === 365 ? 'co rok' : `co ${cycleDays} dni`
}

export const sortUpcoming = (subscriptions: Subscription[]): Subscription[] =>
  subscriptions
    .filter((item) => item.status === 'active' && item.next_payment !== '')
    .slice()
    .sort((left, right) => left.next_payment.localeCompare(right.next_payment) || left.name.localeCompare(right.name, 'pl'))
