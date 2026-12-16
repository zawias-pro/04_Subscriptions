import { useAppStore } from '../store/appStore.ts'
import { DEFAULT_BASE_CURRENCY } from '../domain/types.ts'
import { activeMonthlyTotal, formatMoney, missingRateCurrencies } from '../domain/money.ts'
import { daysUntil, sortUpcoming, todayIsoDate } from '../domain/schedule.ts'
import { cardClass } from './ui.ts'

const SummaryCards = () => {
  const subscriptions = useAppStore((state) => state.subscriptions)
  const rates = useAppStore((state) => state.rates)
  const baseCurrency = useAppStore((state) => state.authUser?.base_currency ?? DEFAULT_BASE_CURRENCY)
  const active = subscriptions.filter((item) => item.status === 'active')
  const monthly = activeMonthlyTotal(subscriptions, baseCurrency, rates)
  const today = todayIsoDate()
  const upcoming = sortUpcoming(subscriptions).filter((item) => {
    const days = daysUntil(item.next_payment, today)
    return days >= 0 && days <= 30
  })
  const missing = missingRateCurrencies(subscriptions, baseCurrency, rates)

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className={cardClass}>
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">Miesięcznie</p>
          <p className="mt-1 text-xl font-bold text-slate-900 sm:text-2xl dark:text-slate-100">
            {formatMoney(monthly, baseCurrency)}
          </p>
        </div>
        <div className={cardClass}>
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">Rocznie</p>
          <p className="mt-1 text-xl font-bold text-slate-900 sm:text-2xl dark:text-slate-100">
            {formatMoney(monthly * 12, baseCurrency)}
          </p>
        </div>
        <div className={cardClass}>
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">Aktywne</p>
          <p className="mt-1 text-xl font-bold text-slate-900 sm:text-2xl dark:text-slate-100">{active.length}</p>
        </div>
        <div className={cardClass}>
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">Do 30 dni</p>
          <p className="mt-1 text-xl font-bold text-slate-900 sm:text-2xl dark:text-slate-100">{upcoming.length}</p>
        </div>
      </div>
      {missing.length > 0 ? (
        <p className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
          Brak kursu dla: {missing.join(', ')}. Pozycje w tych walutach nie są wliczane do kosztu w {baseCurrency}, dopóki
          nie wpiszesz kursu.
        </p>
      ) : null}
    </div>
  )
}

export { SummaryCards }
