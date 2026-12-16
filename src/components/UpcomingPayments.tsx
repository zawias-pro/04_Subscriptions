import { useState } from 'react'
import { useAppStore } from '../store/appStore.ts'
import { errorMessage } from '../lib/records.ts'
import { DEFAULT_BASE_CURRENCY, TYPE_LABELS, type Subscription } from '../domain/types.ts'
import { convertToBase, formatMoney } from '../domain/money.ts'
import { cycleLabel, daysUntil, relativePaymentLabel, sortUpcoming, todayIsoDate } from '../domain/schedule.ts'
import { cardClass, smallButtonClass } from './ui.ts'

const formatDate = (iso: string): string =>
  new Intl.DateTimeFormat('pl-PL', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(
    new Date(`${iso}T00:00:00Z`),
  )

const rowAccent = (days: number): string => {
  if (days < 0) return 'border-l-red-500 bg-red-50/40 dark:bg-red-950/20'
  if (days <= 3) return 'border-l-amber-400'
  return 'border-l-indigo-400 dark:border-l-indigo-500'
}

const relativeClass = (days: number): string => {
  if (days < 0) return 'text-red-700 dark:text-red-400'
  if (days <= 1) return 'text-amber-700 dark:text-amber-400'
  return 'text-slate-600 dark:text-slate-300'
}

const UpcomingPayments = () => {
  const subscriptions = useAppStore((state) => state.subscriptions)
  const rates = useAppStore((state) => state.rates)
  const baseCurrency = useAppStore((state) => state.authUser?.base_currency ?? DEFAULT_BASE_CURRENCY)
  const markPaid = useAppStore((state) => state.markPaid)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const today = todayIsoDate()
  const upcoming = sortUpcoming(subscriptions)

  const pay = async (item: Subscription) => {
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
    <section className={cardClass}>
      <div className="mb-4 flex items-baseline justify-between gap-4">
        <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">Nadchodzące płatności</h2>
        <span className="text-xs text-slate-500 dark:text-slate-400">aktywne pozycje z datą</span>
      </div>
      {actionError ? (
        <p className="mb-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300">
          {actionError}
        </p>
      ) : null}
      {upcoming.length === 0 ? (
        <p className="rounded-xl border border-dashed border-slate-300 px-4 py-8 text-center text-sm text-slate-500 dark:border-slate-700 dark:text-slate-400">
          Brak zaplanowanych płatności. Dodaj pozycję w rejestrze albo ustaw datę następnej płatności.
        </p>
      ) : (
        <ul className="space-y-2">
          {upcoming.map((item) => {
            const days = daysUntil(item.next_payment, today)
            const converted =
              item.currency === baseCurrency ? null : convertToBase(item.amount, item.currency, baseCurrency, rates)
            return (
              <li
                key={item.id}
                className={`flex flex-col gap-3 rounded-xl border border-slate-200 border-l-4 p-3 dark:border-slate-800 sm:flex-row sm:items-center sm:justify-between ${rowAccent(days)}`}
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <p className="font-semibold text-slate-900 dark:text-slate-100">{item.name}</p>
                    {item.estimated ? (
                      <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                        orientacyjna
                      </span>
                    ) : null}
                  </div>
                  <p className="mt-0.5 text-sm text-slate-600 dark:text-slate-300">
                    <span className={`font-medium ${relativeClass(days)}`}>{relativePaymentLabel(days)}</span>
                    {', '}
                    {formatDate(item.next_payment)}, {cycleLabel(item.cycle_days, item.anchor)},{' '}
                    {TYPE_LABELS[item.type]}
                  </p>
                </div>
                <div className="flex shrink-0 items-center justify-between gap-3 sm:justify-end">
                  <div className="text-right">
                    <p className="font-semibold text-slate-900 dark:text-slate-100">
                      {item.estimated ? 'ok. ' : ''}
                      {formatMoney(item.amount, item.currency)}
                    </p>
                    {item.currency !== baseCurrency ? (
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {converted === null ? 'brak kursu' : `≈ ${formatMoney(converted, baseCurrency)}`}
                      </p>
                    ) : null}
                  </div>
                  <button
                    type="button"
                    className={smallButtonClass}
                    onClick={() => void pay(item)}
                    disabled={busyId === item.id}
                  >
                    {busyId === item.id ? '...' : 'Zapłacone'}
                  </button>
                </div>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}

export { UpcomingPayments }
