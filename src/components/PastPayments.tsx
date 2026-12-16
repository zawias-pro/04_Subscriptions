import { useAppStore } from '../store/appStore.ts'
import { DEFAULT_BASE_CURRENCY, type Payment } from '../domain/types.ts'
import { convertToBase, formatMoney } from '../domain/money.ts'
import { subtractDays, todayIsoDate } from '../domain/schedule.ts'
import { cardClass } from './ui.ts'

const formatDate = (iso: string): string =>
  new Intl.DateTimeFormat('pl-PL', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(
    new Date(`${iso}T00:00:00Z`),
  )

const PastPayments = () => {
  const payments = useAppStore((state) => state.payments)
  const rates = useAppStore((state) => state.rates)
  const baseCurrency = useAppStore((state) => state.authUser?.base_currency ?? DEFAULT_BASE_CURRENCY)
  const today = todayIsoDate()
  const cutoff = subtractDays(today, 30)
  const recent = payments
    .filter((item) => item.paid_on >= cutoff && item.paid_on <= today)
    .slice()
    .sort((left, right) => right.paid_on.localeCompare(left.paid_on) || left.name.localeCompare(right.name, 'pl'))

  return (
    <section className={cardClass}>
      <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">Przeszłe płatności</h2>
        <span className="text-xs text-slate-500 dark:text-slate-400">ostatnie 30 dni, {recent.length} pozycji</span>
      </div>
      {recent.length === 0 ? (
        <p className="rounded-xl border border-dashed border-slate-300 px-4 py-8 text-center text-sm text-slate-500 dark:border-slate-700 dark:text-slate-400">
          Brak opłaconych pozycji z ostatnich 30 dni. Kliknij „Zapłacone” przy nadchodzącej płatności.
        </p>
      ) : (
        <ul className="divide-y divide-slate-100 dark:divide-slate-800">
          {recent.map((item: Payment) => {
            const converted =
              item.currency === baseCurrency ? null : convertToBase(item.amount, item.currency, baseCurrency, rates)
            return (
              <li key={item.id} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <p className="font-semibold text-slate-900 dark:text-slate-100">{item.name}</p>
                  <p className="text-sm text-slate-500 dark:text-slate-400">
                    Opłacono {formatDate(item.paid_on)}
                    {item.scheduled_for && item.scheduled_for !== item.paid_on
                      ? `, termin ${formatDate(item.scheduled_for)}`
                      : ''}
                  </p>
                </div>
                <div className="shrink-0 text-left sm:text-right">
                  <p className="font-semibold text-slate-900 dark:text-slate-100">
                    {formatMoney(item.amount, item.currency)}
                  </p>
                  {item.currency !== baseCurrency ? (
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {converted === null ? 'brak kursu' : `≈ ${formatMoney(converted, baseCurrency)}`}
                    </p>
                  ) : null}
                </div>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}

export { PastPayments }
