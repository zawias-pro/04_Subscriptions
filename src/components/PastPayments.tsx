import { useAppStore } from '../store/appStore.ts'
import type { Payment } from '../domain/types.ts'
import { formatMoney } from '../domain/money.ts'
import { paymentForecastMismatch, subtractDays, todayIsoDate } from '../domain/schedule.ts'
import { formatDate, tableCardClass, tableClass, tableRowClass, tdClass, thClass } from './ui.ts'

type PastPaymentsProps = {
  onSelect: (id: string) => void
  onSelectPaymentEvent: (id: string) => void
}

const PastPayments = ({ onSelect, onSelectPaymentEvent }: PastPaymentsProps) => {
  const payments = useAppStore((state) => state.payments)
  const subscriptions = useAppStore((state) => state.subscriptions)
  const priceLogs = useAppStore((state) => state.priceLogs)
  const today = todayIsoDate()
  const cutoff = subtractDays(today, 30)
  const recent = payments
    .filter((item) => item.paid_on >= cutoff && item.paid_on <= today)
    .slice()
    .sort((left, right) => right.paid_on.localeCompare(left.paid_on) || left.name.localeCompare(right.name, 'pl'))

  return (
    <section className={tableCardClass}>
      <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-line px-3 py-2">
        <h2 className="text-sm font-semibold text-ink">Ostatnie zdarzenia płatności</h2>
        <span className="text-xs text-ink-2">ostatnie 30 dni, {recent.length} zdarzeń</span>
      </div>
      {recent.length === 0 ? (
        <p className="px-4 py-8 text-center text-sm text-ink-2">
          Brak zdarzeń płatności z ostatnich 30 dni. Kliknij „Zapłacone” przy nadchodzącej płatności.
        </p>
      ) : (
        <div className="overflow-x-auto">
          <table className={tableClass}>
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
                const subscription = subscriptions.find((entry) => entry.id === item.subscription)
                const mismatch = paymentForecastMismatch(item, subscription, priceLogs)
                return (
                  <tr key={item.id} className={tableRowClass}>
                    <td className={`${tdClass} tabular-nums`}>
                      <div className="inline-flex items-center gap-1">
                        {mismatch.day ? (
                          <span
                            role="img"
                            aria-label="Płatność po terminie"
                            title={`Płatność po terminie: ${formatDate(item.scheduled_for)}`}
                            className="text-xs leading-none"
                          >
                            ❗
                          </span>
                        ) : null}
                        <button
                          type="button"
                          onClick={() => onSelectPaymentEvent(item.id)}
                          title="Pokaż zdarzenie płatności"
                          className="font-medium text-accent hover:underline"
                        >
                          {formatDate(item.paid_on)}
                        </button>
                      </div>
                    </td>
                    <td className={`${tdClass} tabular-nums text-ink-2`}>
                      {item.scheduled_for ? formatDate(item.scheduled_for) : '—'}
                    </td>
                    <td className={`${tdClass} whitespace-normal break-words`}>
                      {subscription ? (
                        <button
                          type="button"
                          onClick={() => onSelect(subscription.id)}
                          title="Pokaż płatność"
                          className="text-left font-medium text-accent hover:underline"
                        >
                          {item.name}
                        </button>
                      ) : (
                        <span className="font-medium">{item.name}</span>
                      )}
                    </td>
                    <td className={`${tdClass} text-right font-medium tabular-nums`}>
                      {mismatch.amount && mismatch.forecast ? (
                        <span
                          role="img"
                          aria-label="Kwota inna niż prognoza"
                          title={`Kwota inna niż prognoza: ${formatMoney(mismatch.forecast.amount, mismatch.forecast.currency)}`}
                          className="mr-1 text-xs leading-none"
                        >
                          ❗
                        </span>
                      ) : null}
                      {formatMoney(item.amount, item.currency)}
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
