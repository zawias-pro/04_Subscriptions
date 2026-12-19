import { useState } from 'react'
import { useAppStore } from '../store/appStore.ts'
import { errorMessage } from '../lib/records.ts'
import type { Payment } from '../domain/types.ts'
import { formatMoney } from '../domain/money.ts'
import { paymentForecastMismatch } from '../domain/schedule.ts'
import { PaymentFormModal } from './PaymentFormModal.tsx'
import {
  dangerButtonClass,
  formatDate,
  primaryButtonClass,
  smallButtonClass,
  tableCardClass,
  tableClass,
  tableRowClass,
  tdClass,
  thClass,
} from './ui.ts'

type PaymentRegisterProps = {
  onSelect: (id: string) => void
  onSelectPaymentEvent: (id: string) => void
}

const PaymentRegister = ({ onSelect, onSelectPaymentEvent }: PaymentRegisterProps) => {
  const payments = useAppStore((state) => state.payments)
  const subscriptions = useAppStore((state) => state.subscriptions)
  const priceLogs = useAppStore((state) => state.priceLogs)
  const deletePayment = useAppStore((state) => state.deletePayment)
  const [formOpen, setFormOpen] = useState(false)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const sorted = payments
    .slice()
    .sort((left, right) => right.paid_on.localeCompare(left.paid_on) || left.name.localeCompare(right.name, 'pl'))

  const remove = async (item: Payment) => {
    if (
      !window.confirm(
        `Usunąć zdarzenie płatności „${item.name}” z ${formatDate(item.paid_on)}?`,
      )
    ) {
      return
    }
    setActionError(null)
    setBusyId(item.id)
    try {
      await deletePayment(item.id)
    } catch (error) {
      setActionError(errorMessage(error))
    } finally {
      setBusyId(null)
    }
  }

  return (
    <section className={tableCardClass}>
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-3 py-2">
        <div className="flex items-baseline gap-2">
          <h2 className="text-sm font-semibold text-ink">Zdarzenia płatności</h2>
          <span className="text-xs text-ink-2">{sorted.length} zdarzeń</span>
        </div>
        <button
          type="button"
          className={`${primaryButtonClass} px-3 py-1.5 text-xs`}
          onClick={() => setFormOpen(true)}
        >
          Dodaj zdarzenie płatności
        </button>
      </div>

      {actionError ? (
        <p className="border-b border-danger-line bg-danger-soft px-3 py-2 text-sm text-danger">{actionError}</p>
      ) : null}

      {sorted.length === 0 ? (
        <p className="px-4 py-8 text-center text-sm text-ink-2">
          Brak zdarzeń płatności. Zdarzenia płatności subskrypcji zapisuje automatycznie cron, a faktury i opłaty
          roczne dodajesz ręcznie.
        </p>
      ) : (
        <div className="overflow-x-auto">
          <table className={`${tableClass} min-w-[680px] table-fixed`}>
            <thead>
              <tr>
                <th className={`${thClass} w-28`}>Opłacono</th>
                <th className={`${thClass} w-28`}>Termin</th>
                <th className={thClass}>Nazwa</th>
                <th className={`${thClass} w-36 text-right`}>Kwota</th>
                <th className={`${thClass} w-40 text-right`}>Akcje</th>
              </tr>
            </thead>
            <tbody>
              {sorted.map((item) => {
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
                    <td className={`${tdClass} overflow-hidden`}>
                      <div className="flex min-w-0 items-baseline gap-2">
                        {subscription ? (
                          <button
                            type="button"
                            onClick={() => onSelect(subscription.id)}
                            title="Pokaż płatność"
                            className="shrink-0 text-left font-medium text-accent hover:underline"
                          >
                            {item.name}
                          </button>
                        ) : (
                          <span className="shrink-0 font-medium">{item.name}</span>
                        )}
                        {item.notes ? (
                          <span className="min-w-0 truncate text-xs text-ink-2" title={item.notes}>
                            {item.notes}
                          </span>
                        ) : null}
                      </div>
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
                    <td className={`${tdClass} text-right`}>
                      <div className="inline-flex flex-nowrap justify-end gap-1.5">
                        <button
                          type="button"
                          className={smallButtonClass}
                          onClick={() => onSelectPaymentEvent(item.id)}
                        >
                          Szczegóły
                        </button>
                        <button
                          type="button"
                          className={dangerButtonClass}
                          onClick={() => void remove(item)}
                          disabled={busyId === item.id}
                        >
                          {busyId === item.id ? '...' : 'Usuń'}
                        </button>
                      </div>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}

      {formOpen ? <PaymentFormModal onClose={() => setFormOpen(false)} /> : null}
    </section>
  )
}

export { PaymentRegister }
