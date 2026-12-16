import { useAppStore } from '../store/appStore.ts'
import { DEFAULT_BASE_CURRENCY, type Payment } from '../domain/types.ts'
import { convertToBase, formatMoney } from '../domain/money.ts'
import { subtractDays, todayIsoDate } from '../domain/schedule.ts'
import { tableCardClass, tableClass, tableRowClass, tdClass, thClass } from './ui.ts'

const formatDate = (iso: string): string =>
  new Intl.DateTimeFormat('pl-PL', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'UTC' }).format(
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
    <section className={tableCardClass}>
      <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-line px-3 py-2">
        <h2 className="text-sm font-semibold text-ink">Przeszłe płatności</h2>
        <span className="text-xs text-ink-2">ostatnie 30 dni, {recent.length} pozycji</span>
      </div>
      {recent.length === 0 ? (
        <p className="px-4 py-8 text-center text-sm text-ink-2">
          Brak opłaconych pozycji z ostatnich 30 dni. Kliknij „Zapłacone” przy nadchodzącej płatności.
        </p>
      ) : (
        <div className="overflow-x-auto">
          <table className={`${tableClass} min-w-[560px]`}>
            <thead>
              <tr>
                <th className={thClass}>Opłacono</th>
                <th className={thClass}>Termin</th>
                <th className={thClass}>Nazwa</th>
                <th className={`${thClass} text-right`}>Kwota</th>
              </tr>
            </thead>
            <tbody>
              {recent.map((item: Payment) => {
                const converted =
                  item.currency === baseCurrency ? null : convertToBase(item.amount, item.currency, baseCurrency, rates)
                return (
                  <tr key={item.id} className={tableRowClass}>
                    <td className={`${tdClass} tabular-nums`}>{formatDate(item.paid_on)}</td>
                    <td className={`${tdClass} tabular-nums text-ink-2`}>
                      {item.scheduled_for ? formatDate(item.scheduled_for) : '—'}
                    </td>
                    <td className={`${tdClass} font-medium`}>{item.name}</td>
                    <td className={`${tdClass} text-right tabular-nums`}>
                      <div className="font-medium">{formatMoney(item.amount, item.currency)}</div>
                      {item.currency !== baseCurrency ? (
                        <div className="text-[11px] text-ink-2">
                          {converted === null ? 'brak kursu' : `≈ ${formatMoney(converted, baseCurrency)}`}
                        </div>
                      ) : null}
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

export { PastPayments }
