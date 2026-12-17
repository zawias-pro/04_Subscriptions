import { useAppStore } from '../store/appStore.ts'
import { DEFAULT_BASE_CURRENCY } from '../domain/types.ts'
import { activeAnnualTotal, activeMonthlyTotal, formatMoney, missingRateCurrencies } from '../domain/money.ts'
import { daysUntil, sortUpcoming, todayIsoDate } from '../domain/schedule.ts'

const SummaryCards = () => {
  const subscriptions = useAppStore((state) => state.subscriptions)
  const rates = useAppStore((state) => state.rates)
  const baseCurrency = useAppStore((state) => state.authUser?.base_currency ?? DEFAULT_BASE_CURRENCY)
  const active = subscriptions.filter((item) => item.status === 'active')
  const monthly = activeMonthlyTotal(subscriptions, baseCurrency, rates)
  const annual = activeAnnualTotal(subscriptions, baseCurrency, rates)
  const today = todayIsoDate()
  const upcoming = sortUpcoming(subscriptions).filter((item) => {
    const days = daysUntil(item.next_payment, today)
    return days >= 0 && days <= 30
  })
  const missing = missingRateCurrencies(subscriptions, baseCurrency, rates)

  return (
    <div className="space-y-2">
      <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
        <div className="rounded-xl border border-line bg-surface px-3 py-2 shadow-sm">
          <p className="text-[11px] font-medium uppercase tracking-wide text-ink-2">Miesięcznie</p>
          <p className="text-lg font-bold tabular-nums text-ink">{formatMoney(monthly, baseCurrency)}</p>
        </div>
        <div className="rounded-xl border border-line bg-surface px-3 py-2 shadow-sm">
          <p className="text-[11px] font-medium uppercase tracking-wide text-ink-2">Rocznie</p>
          <p className="text-lg font-bold tabular-nums text-ink">{formatMoney(annual, baseCurrency)}</p>
        </div>
        <div className="rounded-xl border border-line bg-surface px-3 py-2 shadow-sm">
          <p className="text-[11px] font-medium uppercase tracking-wide text-ink-2">Aktywne</p>
          <p className="text-lg font-bold tabular-nums text-ink">{active.length}</p>
        </div>
        <div className="rounded-xl border border-line bg-surface px-3 py-2 shadow-sm">
          <p className="text-[11px] font-medium uppercase tracking-wide text-ink-2">Do 30 dni</p>
          <p className="text-lg font-bold tabular-nums text-ink">{upcoming.length}</p>
        </div>
      </div>
      {missing.length > 0 ? (
        <p className="rounded-xl border border-warning-line bg-warning-soft px-3 py-2 text-sm text-warning">
          Brak kursu dla: {missing.join(', ')}. Płatności w tych walutach nie są wliczane do kosztu w {baseCurrency}, dopóki
          nie wpiszesz kursu.
        </p>
      ) : null}
    </div>
  )
}

export { SummaryCards }
