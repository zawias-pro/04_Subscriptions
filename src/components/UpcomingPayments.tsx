import { useState } from 'react'
import { useAppStore } from '../store/appStore.ts'
import { errorMessage } from '../lib/records.ts'
import { DEFAULT_BASE_CURRENCY, TYPE_LABELS, type Subscription } from '../domain/types.ts'
import { convertToBase, formatMoney } from '../domain/money.ts'
import { cycleLabel, daysUntil, relativePaymentLabel, sortUpcoming, todayIsoDate } from '../domain/schedule.ts'
import { smallButtonClass, tableCardClass, tableClass, tableRowClass, tdClass, thClass } from './ui.ts'

const formatDate = (iso: string): string =>
  new Intl.DateTimeFormat('pl-PL', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'UTC' }).format(
    new Date(`${iso}T00:00:00Z`),
  )

const rowTint = (days: number): string => {
  if (days < 0) return 'bg-danger-soft'
  if (days <= 1) return 'bg-warning-soft'
  return ''
}

const relativeClass = (days: number): string => {
  if (days < 0) return 'text-danger'
  if (days <= 1) return 'text-warning'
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
  const today = todayIsoDate()
  const upcoming = sortUpcoming(subscriptions)

  const pay = async (item: Subscription) => {
    const confirmed = window.confirm(
      `Oznaczyć „${item.name}” jako zapłacone? Termin następnej płatności przesunie się na kolejny cykl.`,
    )
    if (!confirmed) return
    setActionError(null)
    setBusyId(item.id)
    try {
      await markPaid(item.id)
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
      {upcoming.length === 0 ? (
        <p className="px-4 py-8 text-center text-sm text-ink-2">
          Brak zaplanowanych płatności. Dodaj pozycję w rejestrze albo ustaw datę następnej płatności.
        </p>
      ) : (
        <div className="overflow-x-auto">
          <table className={`${tableClass} min-w-[720px]`}>
            <thead>
              <tr>
                <th className={thClass}>Termin</th>
                <th className={thClass}>Nazwa</th>
                <th className={`${thClass} text-right`}>Kwota</th>
                <th className={thClass}>Cykl</th>
                <th className={thClass}>Typ</th>
                <th className={`${thClass} text-right`}>Akcja</th>
              </tr>
            </thead>
            <tbody>
              {upcoming.map((item) => {
                const days = daysUntil(item.next_payment, today)
                const converted =
                  item.currency === baseCurrency ? null : convertToBase(item.amount, item.currency, baseCurrency, rates)
                return (
                  <tr key={item.id} className={`${tableRowClass} ${rowTint(days)}`}>
                    <td className={tdClass}>
                      <span className="font-medium tabular-nums">{formatDate(item.next_payment)}</span>{' '}
                      <span className={`text-xs ${relativeClass(days)}`}>{relativePaymentLabel(days)}</span>
                    </td>
                    <td className={tdClass}>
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
                      {item.currency !== baseCurrency ? (
                        <div className="text-[11px] text-ink-2">
                          {converted === null ? 'brak kursu' : `≈ ${formatMoney(converted, baseCurrency)}`}
                        </div>
                      ) : null}
                    </td>
                    <td className={`${tdClass} text-ink-2`}>{cycleLabel(item.cycle_days, item.anchor)}</td>
                    <td className={`${tdClass} text-ink-2`}>{TYPE_LABELS[item.type]}</td>
                    <td className={`${tdClass} text-right`}>
                      <button
                        type="button"
                        className={smallButtonClass}
                        onClick={() => void pay(item)}
                        disabled={busyId === item.id}
                      >
                        {busyId === item.id ? '...' : 'Zapłacone'}
                      </button>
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
