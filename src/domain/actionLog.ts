import { formatMoney } from './money.ts'
import {
  STATUS_LABELS,
  TYPE_LABELS,
  type ActionLogAction,
  type ActionLogEntity,
  type ActionLogEntry,
  type ActionLogSnapshot,
  type CurrencyRate,
  type Payment,
  type Subscription,
} from './types.ts'

type FieldKind = 'text' | 'money' | 'status' | 'type' | 'bool' | 'date'

type FieldSpec = {
  key: string
  label: string
  kind?: FieldKind
}

const ENTITY_FIELDS: Record<ActionLogEntity, FieldSpec[]> = {
  payment: [
    { key: 'name', label: 'Nazwa' },
    { key: 'amount', label: 'Kwota', kind: 'money' },
    { key: 'currency', label: 'Waluta' },
    { key: 'cycle_days', label: 'Cykl (dni)' },
    { key: 'anchor', label: 'Kotwica' },
    { key: 'next_payment', label: 'Następna płatność', kind: 'date' },
    { key: 'end_date', label: 'Data zakończenia', kind: 'date' },
    { key: 'status', label: 'Status', kind: 'status' },
    { key: 'type', label: 'Typ', kind: 'type' },
    { key: 'lead_days', label: 'Wyprzedzenie (dni)' },
    { key: 'estimated', label: 'Kwota orientacyjna', kind: 'bool' },
    { key: 'notes', label: 'Uwagi' },
  ],
  payment_event: [
    { key: 'name', label: 'Nazwa' },
    { key: 'amount', label: 'Kwota', kind: 'money' },
    { key: 'currency', label: 'Waluta' },
    { key: 'paid_on', label: 'Opłacono', kind: 'date' },
    { key: 'scheduled_for', label: 'Termin', kind: 'date' },
    { key: 'notes', label: 'Komentarz' },
  ],
  currency_rate: [
    { key: 'code', label: 'Waluta' },
    { key: 'rate_to_base', label: 'Kurs' },
  ],
}

const ENTITY_LABELS: Record<ActionLogEntity, string> = {
  payment: 'Płatność',
  payment_event: 'Zdarzenie płatności',
  currency_rate: 'Kurs waluty',
}

const ACTION_LABELS: Record<ActionLogAction, string> = {
  create: 'Dodano',
  update: 'Zmieniono',
  delete: 'Usunięto',
}

const dateFormatter = new Intl.DateTimeFormat('pl-PL', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  timeZone: 'UTC',
})

const formatDateValue = (value: string): string => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return value
  return dateFormatter.format(new Date(`${value}T00:00:00Z`))
}

const snapshotRecord = (snapshot: ActionLogSnapshot): Record<string, unknown> =>
  snapshot as unknown as Record<string, unknown>

const formatFieldValue = (
  spec: FieldSpec,
  snapshot: ActionLogSnapshot,
  value: unknown,
): string => {
  const record = snapshotRecord(snapshot)
  if (spec.kind === 'money') {
    return formatMoney(Number(value), String(record.currency ?? ''))
  }
  if (spec.key === 'lead_days' && value === -1) return 'domyślne'
  if (spec.kind === 'status') return STATUS_LABELS[value as keyof typeof STATUS_LABELS] ?? String(value)
  if (spec.kind === 'type') return TYPE_LABELS[value as keyof typeof TYPE_LABELS] ?? String(value)
  if (spec.kind === 'bool') return value ? 'tak' : 'nie'
  if (spec.kind === 'date') return formatDateValue(String(value))
  return String(value ?? '')
}

const snapshotName = (entity: ActionLogEntity, snapshot: ActionLogSnapshot): string => {
  if (entity === 'payment') return (snapshot as Subscription).name
  if (entity === 'payment_event') return (snapshot as Payment).name
  return (snapshot as CurrencyRate).code
}

const summaryDetails = (entity: ActionLogEntity, snapshot: ActionLogSnapshot): string => {
  if (entity === 'payment') {
    const item = snapshot as Subscription
    return `${formatMoney(item.amount, item.currency)}, ${TYPE_LABELS[item.type]}, ${STATUS_LABELS[item.status]}, następna ${formatDateValue(item.next_payment) || 'brak'}`
  }
  if (entity === 'payment_event') {
    const item = snapshot as Payment
    const note = item.notes ? `; komentarz: ${item.notes}` : ''
    return `${formatMoney(item.amount, item.currency)}, opłacono ${formatDateValue(item.paid_on)}, termin ${formatDateValue(item.scheduled_for)}${note}`
  }
  const item = snapshot as CurrencyRate
  return `Kurs: ${item.rate_to_base}`
}

const actionTitle = (entity: ActionLogEntity, action: ActionLogAction, name: string): string => {
  if (entity === 'payment') {
    if (action === 'create') return `Dodano płatność „${name}”`
    if (action === 'delete') return `Usunięto płatność „${name}”`
    return `Zmieniono płatność „${name}”`
  }
  if (entity === 'payment_event') {
    if (action === 'create') return `Dodano zdarzenie płatności „${name}”`
    if (action === 'delete') return `Usunięto zdarzenie płatności „${name}”`
    return `Zmieniono zdarzenie płatności „${name}”`
  }
  if (action === 'create') return `Dodano kurs ${name}`
  if (action === 'delete') return `Usunięto kurs ${name}`
  return `Zmieniono kurs ${name}`
}

export const actionLogEntityLabel = (entity: ActionLogEntity): string => ENTITY_LABELS[entity]
export const actionLogActionLabel = (action: ActionLogAction): string => ACTION_LABELS[action]

export type ActionLogDescription = {
  title: string
  details: string
}

export const describeActionLog = (entry: ActionLogEntry): ActionLogDescription => {
  if (entry.action === 'create' || entry.action === 'delete') {
    const snapshot = entry.action === 'create' ? entry.after : entry.before
    if (!snapshot) return { title: 'Niepełny wpis action log', details: '' }
    const name = snapshotName(entry.entity, snapshot)
    return {
      title: actionTitle(entry.entity, entry.action, name),
      details: summaryDetails(entry.entity, snapshot),
    }
  }
  const before = entry.before
  const after = entry.after
  if (!before || !after) return { title: 'Niepełny wpis action log', details: '' }
  const fields = ENTITY_FIELDS[entry.entity]
  const beforeRecord = snapshotRecord(before)
  const afterRecord = snapshotRecord(after)
  const changes = fields
    .filter((field) => beforeRecord[field.key] !== afterRecord[field.key])
    .map((field) => ({
      field,
      text: `${field.label}: ${formatFieldValue(field, before, beforeRecord[field.key])} → ${formatFieldValue(field, after, afterRecord[field.key])}`,
    }))
  const name = snapshotName(entry.entity, after)
  let title = actionTitle(entry.entity, 'update', name)
  const onlyKey = changes.length === 1 ? changes[0].field.key : null
  const priceOnly =
    changes.length > 0 &&
    changes.every((item) =>
      ['amount', 'currency', 'estimated', 'cycle_days'].includes(item.field.key),
    )
  if (entry.entity === 'payment' && priceOnly) {
    title = `Zmiana ceny „${name}”`
  } else if (entry.entity === 'payment' && onlyKey === 'status') {
    const beforeStatus = (before as Subscription).status
    const afterStatus = (after as Subscription).status
    if (afterStatus === 'paused') title = `Wstrzymano płatność „${name}”`
    else if (afterStatus === 'active' && beforeStatus !== 'active') title = `Wznowiono płatność „${name}”`
    else if (afterStatus === 'disabled') title = `Wyłączono płatność „${name}”`
  } else if (entry.entity === 'payment' && onlyKey === 'type') {
    title = `Zmieniono typ płatności „${name}”`
  }
  if (entry.entity === 'payment_event' && changes.length === 1 && changes[0].field.key === 'notes') {
    return {
      title: `Zmieniono komentarz zdarzenia płatności „${snapshotName(entry.entity, after)}”`,
      details: changes[0].text,
    }
  }
  return { title, details: changes.length > 0 ? changes.map((item) => item.text).join('; ') : 'Bez zmian' }
}
