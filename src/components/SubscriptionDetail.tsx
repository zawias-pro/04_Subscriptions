import { useEffect, useState } from 'react'
import { useAppStore } from '../store/appStore.ts'
import { errorMessage } from '../lib/records.ts'
import {
  DEFAULT_BASE_CURRENCY,
  STATUS_LABELS,
  TYPE_LABELS,
  isManualPaymentType,
  type ActionLogEntry,
  type Subscription,
} from '../domain/types.ts'
import { convertToBase, formatMoney, monthlyCostInBase } from '../domain/money.ts'
import {
  anchorLabel,
  cycleLabel,
  daysUntil,
  effectiveLeadDays,
  paymentForecastMismatch,
  relativePaymentLabel,
  simulateOccurrences,
  todayIsoDate,
} from '../domain/schedule.ts'
import { describeActionLog } from '../domain/actionLog.ts'
import { ActionLogEntryModal } from './ActionLogEntryModal.tsx'
import { SubscriptionFormModal } from './SubscriptionFormModal.tsx'
import {
  badgeClass,
  cardClass,
  formatDate,
  formatDateTime,
  primaryButtonClass,
  secondaryButtonClass,
  tableCardClass,
  tableClass,
  tableRowClass,
  tdClass,
  thClass,
} from './ui.ts'

const forecastLabel = (offset: number): string => {
  if (offset === 0) return 'Prognoza: następna'
  return `Prognoza: +${offset}`
}

const weekdayLabel = (isoDate: string): string =>
  new Intl.DateTimeFormat('pl-PL', { weekday: 'short', timeZone: 'UTC' }).format(
    new Date(`${isoDate}T00:00:00Z`),
  )

type TimelineRow = {
  key: string
  sortKey: string
  when: string
  title: string
  details: string
  amount: string
  eventId?: string
  logEntry?: ActionLogEntry
  highlight?: boolean
  dayMismatch?: boolean
  amountMismatch?: boolean
  dayMismatchTitle?: string
  amountMismatchTitle?: string
}

type SubscriptionDetailProps = {
  subscription: Subscription
  onBack: () => void
  onSelectPaymentEvent: (id: string) => void
}

const SubscriptionDetail = ({ subscription, onBack, onSelectPaymentEvent }: SubscriptionDetailProps) => {
  const baseCurrency = useAppStore((state) => state.authUser?.base_currency ?? DEFAULT_BASE_CURRENCY)
  const rates = useAppStore((state) => state.rates)
  const payments = useAppStore((state) => state.payments)
  const markPaid = useAppStore((state) => state.markPaid)
  const loadEntityActionLog = useAppStore((state) => state.loadEntityActionLog)
  const [editing, setEditing] = useState(false)
  const [busy, setBusy] = useState(false)
  const [actionError, setActionError] = useState<string | null>(null)
  const [actionMessage, setActionMessage] = useState<string | null>(null)
  const [paymentLogs, setPaymentLogs] = useState<ActionLogEntry[]>([])
  const [historyError, setHistoryError] = useState<string | null>(null)
  const [selectedLog, setSelectedLog] = useState<ActionLogEntry | null>(null)
  const today = todayIsoDate()

  const refreshHistory = async () => {
    const logs = await loadEntityActionLog('payment', subscription.id)
    setHistoryError(null)
    setPaymentLogs(logs)
  }

  useEffect(() => {
    let cancelled = false
    loadEntityActionLog('payment', subscription.id)
      .then((logs) => {
        if (cancelled) return
        setHistoryError(null)
        setPaymentLogs(logs)
      })
      .catch((error) => {
        if (!cancelled) setHistoryError(errorMessage(error))
      })
    return () => {
      cancelled = true
    }
  }, [loadEntityActionLog, subscription])

  const convertedMonthly = monthlyCostInBase(subscription, baseCurrency, rates)
  const convertedAmount =
    subscription.currency === baseCurrency
      ? null
      : convertToBase(subscription.amount, subscription.currency, baseCurrency, rates)
  const eventRows: TimelineRow[] = payments
    .filter((item) => item.subscription === subscription.id)
    .map((item) => {
      const mismatch = paymentForecastMismatch(item, subscription, paymentLogs)
      const termOffset = daysUntil(item.paid_on, item.scheduled_for)
      const termLabel =
        termOffset === 0 ? 'termin=' : `termin${termOffset > 0 ? '+' : ''}${termOffset}d`
      return {
        key: `event-${item.id}`,
        sortKey: `${item.paid_on}T00:00:00.000Z`,
        when: formatDate(item.paid_on),
        title: `Zapłacono (${termLabel})`,
        details: `Termin: ${formatDate(item.scheduled_for)}${item.name !== subscription.name ? `; nazwa: ${item.name}` : ''}${item.notes ? `; komentarz: ${item.notes}` : ''}`,
        amount: formatMoney(item.amount, item.currency),
        eventId: item.id,
        dayMismatch: mismatch.day,
        amountMismatch: mismatch.amount,
        dayMismatchTitle: mismatch.day ? `Płatność po terminie: ${formatDate(item.scheduled_for)}` : undefined,
        amountMismatchTitle:
          mismatch.amount && mismatch.forecast
            ? `Kwota inna niż prognoza: ${formatMoney(mismatch.forecast.amount, mismatch.forecast.currency)}`
            : undefined,
      }
    })
  const changeRows: TimelineRow[] = paymentLogs.map((entry) => {
    const description = describeActionLog(entry)
    const effectiveOn = entry.effective_on
    const createdTime = entry.created.slice(11)
    return {
      key: `log-${entry.id}`,
      sortKey: effectiveOn
        ? `${effectiveOn}T${createdTime || '00:00:00.000Z'}`
        : entry.created.replace(' ', 'T'),
      when: effectiveOn ? formatDate(effectiveOn) : formatDateTime(entry.created),
      title: description.title,
      details: description.details,
      amount: '—',
      logEntry: entry,
    }
  })
  const forecast =
    subscription.status === 'active' && subscription.next_payment
      ? simulateOccurrences(
          subscription.next_payment,
          subscription.cycle_days,
          subscription.anchor,
          0,
          5,
          subscription.end_date,
        )
      : []
  const forecastRows: TimelineRow[] = forecast.map((item) => ({
    key: `forecast-${item.offset}`,
    sortKey: `${item.date}T00:00:00.000Z`,
    when: formatDate(item.date),
    title: forecastLabel(item.offset),
    details: `Dzień tygodnia: ${weekdayLabel(item.date)}`,
    amount: `${subscription.estimated ? 'ok. ' : ''}${formatMoney(subscription.amount, subscription.currency)}`,
    highlight: item.offset === 0,
  }))
  const timelineRows = [...changeRows, ...eventRows, ...forecastRows].sort((left, right) =>
    left.sortKey.localeCompare(right.sortKey),
  )
  const historyCount = changeRows.length + eventRows.length
  const days = subscription.next_payment ? daysUntil(subscription.next_payment, today) : null

  const pay = async () => {
    const confirmed = window.confirm(
      `Oznaczyć „${subscription.name}” jako zapłacone? Termin następnej płatności przesunie się na kolejny cykl.`,
    )
    if (!confirmed) return
    setActionError(null)
    setActionMessage(null)
    setBusy(true)
    try {
      const result = await markPaid(subscription.id)
      const skipped = result.skipped > 0 ? ` Pominięto ${result.skipped} zaległych terminów.` : ''
      const next = result.nextPayment
        ? ` Następna: ${formatDate(result.nextPayment)}.`
        : ' Brak kolejnej płatności.'
      setActionMessage(`Zapisano zdarzenie płatności.${skipped}${next}`)
    } catch (error) {
      setActionError(errorMessage(error))
    } finally {
      setBusy(false)
    }
  }

  const renderTimelineTitle = (row: TimelineRow) => {
    if (row.eventId) {
      return (
        <button
          type="button"
          onClick={() => onSelectPaymentEvent(row.eventId!)}
          title="Pokaż zdarzenie płatności"
          className="block max-w-full truncate text-left font-medium text-accent hover:underline"
        >
          {row.title}
        </button>
      )
    }
    if (row.logEntry) {
      return (
        <button
          type="button"
          onClick={() => setSelectedLog(row.logEntry!)}
          title="Zarządzaj wpisem zmiany"
          className="block max-w-full truncate text-left font-medium text-accent hover:underline"
        >
          {row.title}
        </button>
      )
    }
    return <span className={`font-medium ${row.highlight ? 'text-accent' : ''}`}>{row.title}</span>
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button type="button" className={secondaryButtonClass} onClick={onBack}>
          ← Wróć
        </button>
        <div className="flex items-center gap-2">
          {subscription.status === 'active' && subscription.next_payment && isManualPaymentType(subscription.type) ? (
            <button type="button" className={secondaryButtonClass} onClick={() => void pay()} disabled={busy}>
              {busy ? '...' : 'Zapłacone'}
            </button>
          ) : null}
          {subscription.status === 'active' && subscription.next_payment && !isManualPaymentType(subscription.type) ? (
            <span
              className="text-xs text-ink-2"
              title="Automatyczna: zdarzenie płatności zapisuje się samo w terminie"
            >
              automatyczna
            </span>
          ) : null}
          <button type="button" className={primaryButtonClass} onClick={() => setEditing(true)}>
            Edytuj
          </button>
        </div>
      </div>

      {actionError ? (
        <p className="rounded-xl border border-danger-line bg-danger-soft px-4 py-3 text-sm text-danger">{actionError}</p>
      ) : null}
      {actionMessage ? (
        <p className="rounded-xl border border-success-line bg-success-soft px-4 py-3 text-sm text-success">
          {actionMessage}
        </p>
      ) : null}

      <section className={cardClass}>
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-line pb-3">
          <div>
            <h2 className="text-xl font-bold text-ink">{subscription.name}</h2>
            <div className="mt-1 flex flex-wrap items-center gap-2">
              <span className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${badgeClass(subscription.status)}`}>
                {STATUS_LABELS[subscription.status]}
              </span>
              <span className="rounded-full bg-surface-2 px-2 py-0.5 text-[11px] font-medium text-ink-2">
                {TYPE_LABELS[subscription.type]}
              </span>
            </div>
          </div>
          <div className="text-right">
            <p className="text-xl font-bold tabular-nums text-ink">
              {subscription.estimated ? 'ok. ' : ''}
              {formatMoney(subscription.amount, subscription.currency)}
            </p>
            {convertedAmount !== null ? (
              <p className="text-xs text-ink-2">≈ {formatMoney(convertedAmount, baseCurrency)}</p>
            ) : null}
          </div>
        </div>

        <dl className="mt-4 grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2 lg:grid-cols-3">
          <div>
            <dt className="text-[11px] font-semibold uppercase tracking-wide text-ink-2">Koszt miesięczny</dt>
            <dd className="mt-0.5 tabular-nums text-ink">
              {convertedMonthly === null ? 'brak kursu' : `${formatMoney(convertedMonthly, baseCurrency)} / mies.`}
            </dd>
          </div>
          <div>
            <dt className="text-[11px] font-semibold uppercase tracking-wide text-ink-2">Cykl</dt>
            <dd className="mt-0.5 text-ink">{cycleLabel(subscription.cycle_days, subscription.anchor)}</dd>
          </div>
          <div>
            <dt className="text-[11px] font-semibold uppercase tracking-wide text-ink-2">Kotwica daty</dt>
            <dd className="mt-0.5 text-ink">{anchorLabel(subscription.anchor) || 'Brak kotwicy'}</dd>
          </div>
          <div>
            <dt className="text-[11px] font-semibold uppercase tracking-wide text-ink-2">Następna płatność</dt>
            <dd className="mt-0.5 tabular-nums text-ink">
              {subscription.next_payment ? (
                <>
                  {formatDate(subscription.next_payment)}
                  {days !== null ? (
                    <span className="ml-1.5 text-xs text-ink-2">({relativePaymentLabel(days)})</span>
                  ) : null}
                </>
              ) : (
                'brak daty'
              )}
            </dd>
          </div>
          <div>
            <dt className="text-[11px] font-semibold uppercase tracking-wide text-ink-2">Data zakończenia</dt>
            <dd className="mt-0.5 tabular-nums text-ink">
              {subscription.end_date ? formatDate(subscription.end_date) : '—'}
            </dd>
          </div>
          <div>
            <dt className="text-[11px] font-semibold uppercase tracking-wide text-ink-2">Kwota orientacyjna</dt>
            <dd className="mt-0.5 text-ink">{subscription.estimated ? 'tak' : 'nie'}</dd>
          </div>
          <div>
            <dt className="text-[11px] font-semibold uppercase tracking-wide text-ink-2">Wyprzedzenie</dt>
            <dd className="mt-0.5 tabular-nums text-ink">
              {effectiveLeadDays(subscription.lead_days, subscription.cycle_days, subscription.anchor)} dni
              {subscription.lead_days < 0 ? ' (domyślne)' : ''}
            </dd>
          </div>
          <div className="sm:col-span-2 lg:col-span-3">
            <dt className="text-[11px] font-semibold uppercase tracking-wide text-ink-2">Uwagi</dt>
            <dd className="mt-0.5 whitespace-pre-wrap text-ink">{subscription.notes || '—'}</dd>
          </div>
        </dl>
      </section>

      <section className={tableCardClass}>
        <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-line px-3 py-2">
          <h3 className="text-sm font-semibold text-ink">Historia i prognoza płatności</h3>
          <span className="text-xs text-ink-2">
            {historyCount} w historii, {forecastRows.length} w prognozie
          </span>
        </div>

        {historyError ? (
          <p className="border-b border-danger-line bg-danger-soft px-3 py-2 text-sm text-danger">{historyError}</p>
        ) : null}
        {timelineRows.length === 0 ? (
          <p className="px-4 py-6 text-center text-sm text-ink-2">Brak historii i prognozy płatności.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className={`${tableClass} min-w-[720px] table-fixed`}>
              <thead>
                <tr>
                  <th className={`${thClass} w-36`}>Kiedy</th>
                  <th className={`${thClass} w-56`}>Zdarzenie</th>
                  <th className={thClass}>Szczegóły</th>
                  <th className={`${thClass} w-32 text-right`}>Kwota</th>
                </tr>
              </thead>
              <tbody>
                {timelineRows.map((row) => (
                  <tr
                    key={row.key}
                    className={`${tableRowClass} ${row.highlight ? 'bg-accent-soft font-semibold' : ''}`}
                  >
                    <td
                      className={`${tdClass} whitespace-nowrap tabular-nums ${row.highlight ? 'text-accent' : 'text-ink-2'}`}
                    >
                      <div className="inline-flex items-center gap-1">
                        {row.dayMismatch ? (
                          <span
                            role="img"
                            aria-label="Płatność po terminie"
                            title={row.dayMismatchTitle}
                            className="text-xs leading-none"
                          >
                            ❗
                          </span>
                        ) : null}
                        {row.when}
                      </div>
                    </td>
                    <td className="overflow-hidden px-2 py-1.5 align-middle text-ink sm:px-3">
                      <div className="truncate" title={row.title}>
                        {renderTimelineTitle(row)}
                      </div>
                    </td>
                    <td className="overflow-hidden px-2 py-1.5 align-middle text-ink-2 sm:px-3">
                      <div className="truncate" title={row.details}>
                        {row.details}
                      </div>
                    </td>
                    <td className={`${tdClass} text-right tabular-nums ${row.highlight ? 'text-accent' : ''}`}>
                      {row.amountMismatch ? (
                        <span
                          role="img"
                          aria-label="Kwota inna niż prognoza"
                          title={row.amountMismatchTitle}
                          className="mr-1 text-xs leading-none"
                        >
                          ❗
                        </span>
                      ) : null}
                      {row.amount}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {editing ? <SubscriptionFormModal subscription={subscription} onClose={() => setEditing(false)} /> : null}
      {selectedLog ? (
        <ActionLogEntryModal
          key={selectedLog.id}
          entry={selectedLog}
          onClose={() => setSelectedLog(null)}
          onChanged={refreshHistory}
        />
      ) : null}
    </div>
  )
}

export { SubscriptionDetail }
