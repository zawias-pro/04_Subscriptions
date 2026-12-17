import { useState } from 'react'
import { useAppStore } from '../store/appStore.ts'
import { errorMessage } from '../lib/records.ts'
import {
  DEFAULT_BASE_CURRENCY,
  STATUS_LABELS,
  TYPE_LABELS,
  isManualPaymentType,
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
import { SubscriptionFormModal } from './SubscriptionFormModal.tsx'
import {
  badgeClass,
  cardClass,
  formatDate,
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

type SubscriptionDetailProps = {
  subscription: Subscription
  onBack: () => void
}

const SubscriptionDetail = ({ subscription, onBack }: SubscriptionDetailProps) => {
  const baseCurrency = useAppStore((state) => state.authUser?.base_currency ?? DEFAULT_BASE_CURRENCY)
  const rates = useAppStore((state) => state.rates)
  const payments = useAppStore((state) => state.payments)
  const markPaid = useAppStore((state) => state.markPaid)
  const [editing, setEditing] = useState(false)
  const [busy, setBusy] = useState(false)
  const [actionError, setActionError] = useState<string | null>(null)
  const [actionMessage, setActionMessage] = useState<string | null>(null)
  const today = todayIsoDate()

  const convertedMonthly = monthlyCostInBase(subscription, baseCurrency, rates)
  const convertedAmount =
    subscription.currency === baseCurrency
      ? null
      : convertToBase(subscription.amount, subscription.currency, baseCurrency, rates)
  const history = payments
    .filter((item) => item.subscription === subscription.id)
    .slice()
    .sort(
      (left, right) =>
        left.paid_on.localeCompare(right.paid_on) || left.scheduled_for.localeCompare(right.scheduled_for),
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
      setActionMessage(`Zapisano płatność.${skipped} Następna: ${formatDate(result.nextPayment)}.`)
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
            <span className="text-xs text-ink-2" title="Płatność automatyczna: zapisuje się sama w terminie">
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
            {history.length} płatności w historii, {forecast.length} w prognozie
          </span>
        </div>
        {history.length === 0 && forecast.length === 0 ? (
          <p className="px-4 py-6 text-center text-sm text-ink-2">
            Brak płatności w historii i brak daty następnej płatności do prognozy.
          </p>
        ) : (
          <>
            {history.length === 0 ? (
              <p className="border-b border-line px-3 py-2 text-xs text-ink-2">Brak zapisanych płatności w historii.</p>
            ) : null}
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
                  {history.map((item) => (
                    <tr key={item.id} className={tableRowClass}>
                      <td className={tdClass}>
                        <span className="font-medium">Opłacono</span>
                        <span className="ml-1.5 text-xs text-ink-2 tabular-nums">{formatDate(item.paid_on)}</span>
                      </td>
                      <td className={`${tdClass} tabular-nums`}>{formatDate(item.scheduled_for)}</td>
                      <td className={`${tdClass} hidden text-ink-2 sm:table-cell`}>{weekdayLabel(item.scheduled_for)}</td>
                      <td className={`${tdClass} text-right font-medium tabular-nums`}>
                        {formatMoney(item.amount, item.currency)}
                      </td>
                    </tr>
                  ))}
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
            {!subscription.next_payment ? (
              <p className="border-t border-line px-3 py-2 text-xs text-ink-2">
                Pozycja nie ma daty następnej płatności, więc prognoza jest niedostępna.
              </p>
            ) : null}
          </>
        )}
      </section>

      {editing ? <SubscriptionFormModal subscription={subscription} onClose={() => setEditing(false)} /> : null}
    </div>
  )
}

export { SubscriptionDetail }
