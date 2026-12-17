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
  relativePaymentLabel,
  simulateOccurrences,
  todayIsoDate,
} from '../domain/schedule.ts'
import { describeActionLog } from '../domain/actionLog.ts'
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

const occurrenceLabel = (offset: number): string => {
  if (offset === 0) return 'Następna'
  if (offset < 0) return `${-offset} wstecz`
  return `+${offset}`
}

const weekdayLabel = (isoDate: string): string =>
  new Intl.DateTimeFormat('pl-PL', { weekday: 'short', timeZone: 'UTC' }).format(
    new Date(`${isoDate}T00:00:00Z`),
  )

type HistoryRow = {
  key: string
  sortKey: string
  when: string
  title: string
  details: string
  eventId?: string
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
  const today = todayIsoDate()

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
  const eventRows: HistoryRow[] = payments
    .filter((item) => item.subscription === subscription.id)
    .map((item) => ({
      key: `event-${item.id}`,
      sortKey: `${item.paid_on}T00:00:00.000Z`,
      when: formatDate(item.paid_on),
      title: 'Zapłacono',
      details: `${formatMoney(item.amount, item.currency)}; termin ${formatDate(item.scheduled_for)}${item.name !== subscription.name ? `; nazwa: ${item.name}` : ''}`,
      eventId: item.id,
    }))
  const changeRows: HistoryRow[] = paymentLogs.map((entry) => {
    const description = describeActionLog(entry)
    return {
      key: `log-${entry.id}`,
      sortKey: entry.created.replace(' ', 'T'),
      when: formatDateTime(entry.created),
      title: description.title,
      details: description.details,
    }
  })
  const historyRows = [...changeRows, ...eventRows].sort((left, right) =>
    right.sortKey.localeCompare(left.sortKey),
  )
  const forecast = subscription.next_payment
    ? simulateOccurrences(subscription.next_payment, subscription.cycle_days, subscription.anchor, 0, 5)
    : []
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
      setActionMessage(
        `Zapisano zdarzenie płatności.${skipped} Następna: ${formatDate(result.nextPayment)}.`,
      )
    } catch (error) {
      setActionError(errorMessage(error))
    } finally {
      setBusy(false)
    }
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
            <dd className="mt-0.5 text-ink">{anchorLabel(subscription.anchor) || 'Data + cykl'}</dd>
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
            <dt className="text-[11px] font-semibold uppercase tracking-wide text-ink-2">Kwota orientacyjna</dt>
            <dd className="mt-0.5 text-ink">{subscription.estimated ? 'tak' : 'nie'}</dd>
          </div>
          <div>
            <dt className="text-[11px] font-semibold uppercase tracking-wide text-ink-2">Wyprzedzenie</dt>
            <dd className="mt-0.5 tabular-nums text-ink">{subscription.lead_days} dni</dd>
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
            {historyRows.length} w historii, {forecast.length} w prognozie
          </span>
        </div>

        <div className="border-b border-line bg-surface-2 px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wide text-ink-2">
          Historia płatności
        </div>
        {historyError ? (
          <p className="border-b border-danger-line bg-danger-soft px-3 py-2 text-sm text-danger">{historyError}</p>
        ) : null}
        {historyRows.length === 0 ? (
          <p className="border-b border-line px-4 py-6 text-center text-sm text-ink-2">
            Brak historii płatności.
          </p>
        ) : (
          <div className="overflow-x-auto border-b border-line">
            <table className={tableClass}>
              <thead>
                <tr>
                  <th className={thClass}>Kiedy</th>
                  <th className={thClass}>Zdarzenie</th>
                  <th className={thClass}>Szczegóły</th>
                </tr>
              </thead>
              <tbody>
                {historyRows.map((row) => (
                  <tr key={row.key} className={tableRowClass}>
                    <td className={`${tdClass} whitespace-nowrap tabular-nums text-ink-2`}>{row.when}</td>
                    <td className={tdClass}>
                      {row.eventId ? (
                        <button
                          type="button"
                          onClick={() => onSelectPaymentEvent(row.eventId!)}
                          title="Pokaż zdarzenie płatności"
                          className="text-left font-medium text-accent hover:underline"
                        >
                          {row.title}
                        </button>
                      ) : (
                        <span className="font-medium">{row.title}</span>
                      )}
                    </td>
                    <td className={`${tdClass} whitespace-normal text-ink-2`}>{row.details}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <div className="border-b border-line bg-surface-2 px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wide text-ink-2">
          Prognoza płatności (6 w przód)
        </div>
        {!subscription.next_payment ? (
          <p className="px-4 py-6 text-center text-sm text-ink-2">
            Płatność nie ma daty następnej płatności, więc prognoza jest niedostępna.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className={tableClass}>
              <thead>
                <tr>
                  <th className={thClass}>Wystąpienie</th>
                  <th className={thClass}>Termin</th>
                  <th className={`${thClass} hidden sm:table-cell`}>Dzień tygodnia</th>
                  <th className={`${thClass} text-right`}>Kwota</th>
                </tr>
              </thead>
              <tbody>
                {forecast.map((item) => (
                  <tr
                    key={`forecast-${item.offset}`}
                    className={`${tableRowClass} ${item.offset === 0 ? 'bg-accent-soft font-semibold' : ''}`}
                  >
                    <td className={`${tdClass} ${item.offset === 0 ? 'text-accent' : 'text-ink-2'}`}>
                      {occurrenceLabel(item.offset)}
                    </td>
                    <td className={`${tdClass} tabular-nums`}>{formatDate(item.date)}</td>
                    <td className={`${tdClass} hidden text-ink-2 sm:table-cell`}>{weekdayLabel(item.date)}</td>
                    <td className={`${tdClass} text-right tabular-nums`}>
                      {subscription.estimated ? 'ok. ' : ''}
                      {formatMoney(subscription.amount, subscription.currency)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {editing ? <SubscriptionFormModal subscription={subscription} onClose={() => setEditing(false)} /> : null}
    </div>
  )
}

export { SubscriptionDetail }
