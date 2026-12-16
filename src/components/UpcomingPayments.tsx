import { useState } from 'react'
import { useAppStore } from '../store/appStore.ts'
import { errorMessage } from '../lib/records.ts'
import {
  DEFAULT_BASE_CURRENCY,
  TYPE_LABELS,
  isManualPaymentType,
  type Subscription,
} from '../domain/types.ts'
import { conversionLabel, convertToBase, formatMoney } from '../domain/money.ts'
import { cycleLabel, daysUntil, relativePaymentLabel, sortUpcoming, todayIsoDate } from '../domain/schedule.ts'
import { formatDate, smallButtonClass, tableCardClass, tableClass, tableRowClass, tdClass, thClass } from './ui.ts'

const rowTint = (days: number, leadDays: number): string => {
  if (days < 0) return 'bg-danger-soft'
  if (days <= leadDays) return 'bg-warning-soft'
  return ''
}

const relativeClass = (days: number, leadDays: number): string => {
  if (days < 0) return 'text-danger'
  if (days <= leadDays) return 'text-warning'
  return 'text-ink-2'
}

type UpcomingPaymentsProps = {
  onSelect: (id: string) => void
}

const UpcomingPayments = ({ onSelect }: UpcomingPaymentsProps) => {
  const subscriptions = useAppStore((state) => state.subscriptions)
  const rates = useAppStore((state) => state.rates)
  const baseCurrency = useAppStore((state) => state.authUser?.base_currency ?? DEFAULT_BASE_CURRENCY)
  const markPaid = useAppStore((state) => state.markPaid)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const [actionMessage, setActionMessage] = useState<string | null>(null)
  const today = todayIsoDate()
  const upcoming = sortUpcoming(subscriptions)

  const pay = async (item: Subscription) => {
    if (!isManualPaymentType(item.type)) return
    const confirmed = window.confirm(
      `Oznaczyć „${item.name}” jako zapłacone? Termin następnej płatności przesunie się na kolejny cykl.`,
    )
    if (!confirmed) return
    setActionError(null)
    setActionMessage(null)
    setBusyId(item.id)
    try {
      const result = await markPaid(item.id)
      const skipped =
        result.skipped > 0 ? ` Pominięto ${result.skipped} zaległych terminów.` : ''
      setActionMessage(`Zapisano płatność „${item.name}”.${skipped} Następna: ${formatDate(result.nextPayment)}.`)
    } catch (error) {
      setActionError(errorMessage(error))
    } finally {
      setBusyId(null)
    }
  }

  return (
    <section className={tableCardClass}>
      <div className="flex items-baseline justify-between gap-4 border-b border-line px-3 py-2">
        <h2 className="text-sm font-semibold text-ink">Nadchodzące płatności</h2>
        <span className="text-xs text-ink-2">{upcoming.length} pozycji</span>
      </div>
      {actionError ? <p className="border-b border-danger-line bg-danger-soft px-3 py-2 text-sm text-danger">{actionError}</p> : null}
      {actionMessage ? (
        <p className="border-b border-success-line bg-success-soft px-3 py-2 text-sm text-success">{actionMessage}</p>
      ) : null}
      {upcoming.length === 0 ? (
        <p className="px-4 py-8 text-center text-sm text-ink-2">
          Brak zaplanowanych płatności. Dodaj pozycję w rejestrze albo ustaw datę następnej płatności.
        </p>
      ) : (
        <div className="overflow-x-auto">
          <table className={tableClass}>
            <thead>
              <tr>
                <th className={thClass}>Termin</th>
                <th className={thClass}>Nazwa</th>
                <th className={`${thClass} text-right`}>Kwota</th>
                <th className={`${thClass} hidden md:table-cell`}>Cykl</th>
                <th className={`${thClass} hidden md:table-cell`}>Typ</th>
                <th className={`${thClass} text-right`}>Akcja</th>
              </tr>
            </thead>
            <tbody>
              {upcoming.map((item) => {
                const days = daysUntil(item.next_payment, today)
                const converted =
                  item.currency === baseCurrency ? null : convertToBase(item.amount, item.currency, baseCurrency, rates)
                return (
                  <tr key={item.id} className={`${tableRowClass} ${rowTint(days, item.lead_days)}`}>
                    <td className={tdClass}>
                      <span className="font-medium tabular-nums">{formatDate(item.next_payment)}</span>{' '}
                      <span className={`text-xs ${relativeClass(days, item.lead_days)}`}>{relativePaymentLabel(days)}</span>
                    </td>
                    <td className={`${tdClass} whitespace-normal break-words`}>
                      <button
                        type="button"
                        onClick={() => onSelect(item.id)}
                        title="Pokaż szczegóły"
                        className="text-left font-medium text-accent hover:underline"
                      >
                        {item.name}
                      </button>
                      {item.estimated ? (
                        <span className="ml-1.5 rounded bg-surface-2 px-1.5 py-0.5 text-[10px] font-medium text-ink-2">
                          orient.
                        </span>
                      ) : null}
                    </td>
                    <td className={`${tdClass} text-right tabular-nums`}>
                      <div className="font-medium">
                        {item.estimated ? 'ok. ' : ''}
                        {formatMoney(item.amount, item.currency)}
                      </div>
                      <div className="min-h-4 text-[11px] leading-4 text-ink-2">
                        {conversionLabel(item.currency, baseCurrency, converted) || (
                          <span aria-hidden="true">&nbsp;</span>
                        )}
                      </div>
                    </td>
                    <td className={`${tdClass} hidden text-ink-2 md:table-cell`}>{cycleLabel(item.cycle_days, item.anchor)}</td>
                    <td className={`${tdClass} hidden text-ink-2 md:table-cell`}>{TYPE_LABELS[item.type]}</td>
                    <td className={`${tdClass} text-right`}>
                      {isManualPaymentType(item.type) ? (
                        <button
                          type="button"
                          className={smallButtonClass}
                          onClick={() => void pay(item)}
                          disabled={busyId === item.id}
                        >
                          {busyId === item.id ? '...' : 'Zapłacone'}
                        </button>
                      ) : (
                        <span
                          className="inline-flex min-h-11 items-center justify-end text-[11px] text-ink-2 sm:min-h-7"
                          title="Płatność automatyczna: zapisuje się sama w terminie"
                        >
                          automatyczna
                        </span>
                      )}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}

export { UpcomingPayments }
