import { useState } from 'react'
import { useAppStore } from '../store/appStore.ts'
import { errorMessage } from '../lib/records.ts'
import {
  DEFAULT_BASE_CURRENCY,
  STATUSES,
  STATUS_LABELS,
  TYPE_LABELS,
  type Status,
  type Subscription,
} from '../domain/types.ts'
import { formatMoney, monthlyCostInBase } from '../domain/money.ts'
import { cycleLabel } from '../domain/schedule.ts'
import { SubscriptionFormModal } from './SubscriptionFormModal.tsx'
import {
  badgeClass,
  dangerButtonClass,
  formatDate,
  inputClass,
  primaryButtonClass,
  smallButtonClass,
  tableCardClass,
  tableClass,
  tableRowClass,
  tdClass,
  thClass,
} from './ui.ts'

type StatusFilter = 'all' | Status

const monthlyLabel = (item: Subscription, convertedMonthly: number | null, baseCurrency: Subscription['currency']): string => {
  if (convertedMonthly !== null) return `${formatMoney(convertedMonthly, baseCurrency)} / mies.`
  if (item.currency === baseCurrency) return ''
  return 'brak kursu'
}

type RegisterProps = {
  onSelect: (id: string) => void
}

const Register = ({ onSelect }: RegisterProps) => {
  const subscriptions = useAppStore((state) => state.subscriptions)
  const rates = useAppStore((state) => state.rates)
  const baseCurrency = useAppStore((state) => state.authUser?.base_currency ?? DEFAULT_BASE_CURRENCY)
  const deleteSubscription = useAppStore((state) => state.deleteSubscription)
  const [filter, setFilter] = useState<StatusFilter>('all')
  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState<Subscription | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)

  const filtered = subscriptions
    .filter((item) => filter === 'all' || item.status === filter)
    .slice()
    .sort((left, right) => left.name.localeCompare(right.name, 'pl'))

  const openNew = () => {
    setEditing(null)
    setFormOpen(true)
  }

  const openEdit = (item: Subscription) => {
    setEditing(item)
    setFormOpen(true)
  }

  const remove = async (item: Subscription) => {
    if (!window.confirm(`Usunąć pozycję „${item.name}”?`)) return
    setActionError(null)
    setBusyId(item.id)
    try {
      await deleteSubscription(item.id)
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
          <h2 className="text-sm font-semibold text-ink">Rejestr</h2>
          <span className="text-xs text-ink-2">
            {filtered.length} z {subscriptions.length} pozycji
          </span>
        </div>
        <div className="flex items-center gap-2">
          <label htmlFor="status-filter" className="sr-only">
            Status
          </label>
          <select
            id="status-filter"
            className={`${inputClass} w-auto py-1.5 text-xs`}
            value={filter}
            onChange={(event) => setFilter(event.target.value as StatusFilter)}
          >
            <option value="all">Wszystkie statusy</option>
            {STATUSES.map((status) => (
              <option key={status} value={status}>
                {STATUS_LABELS[status]}
              </option>
            ))}
          </select>
          <button type="button" className={`${primaryButtonClass} px-3 py-1.5 text-xs`} onClick={openNew}>
            Dodaj pozycję
          </button>
        </div>
      </div>

      {actionError ? <p className="border-b border-danger-line bg-danger-soft px-3 py-2 text-sm text-danger">{actionError}</p> : null}

      {filtered.length === 0 ? (
        <p className="px-4 py-8 text-center text-sm text-ink-2">Brak pozycji w rejestrze.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className={tableClass}>
            <thead>
              <tr>
                <th className={thClass}>Nazwa</th>
                <th className={`${thClass} text-right`}>Kwota</th>
                <th className={`${thClass} hidden md:table-cell`}>Cykl</th>
                <th className={`${thClass} hidden sm:table-cell`}>Następna</th>
                <th className={thClass}>Status</th>
                <th className={`${thClass} hidden md:table-cell`}>Typ</th>
                <th className={`${thClass} text-right`}>Akcje</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((item) => {
                const convertedMonthly = monthlyCostInBase(item, baseCurrency, rates)
                return (
                  <tr key={item.id} className={tableRowClass}>
                    <td className={`${tdClass} max-w-[150px] whitespace-normal break-words sm:max-w-[300px]`}>
                      <button
                        type="button"
                        onClick={() => onSelect(item.id)}
                        title="Pokaż szczegóły"
                        className="text-left font-medium text-accent hover:underline"
                      >
                        {item.name}
                      </button>
                      {item.notes ? (
                        <div className="truncate text-[11px] text-ink-2" title={item.notes}>
                          {item.notes}
                        </div>
                      ) : null}
                    </td>
                    <td className={`${tdClass} text-right tabular-nums`}>
                      <div className="font-medium">
                        {item.estimated ? 'ok. ' : ''}
                        {formatMoney(item.amount, item.currency)}
                      </div>
                      <div className="min-h-4 text-[11px] leading-4 text-ink-2">
                        {monthlyLabel(item, convertedMonthly, baseCurrency) || <span aria-hidden="true">&nbsp;</span>}
                      </div>
                    </td>
                    <td className={`${tdClass} hidden text-ink-2 md:table-cell`}>
                      {cycleLabel(item.cycle_days, item.anchor)}
                    </td>
                    <td className={`${tdClass} hidden tabular-nums text-ink-2 sm:table-cell`}>
                      {item.next_payment ? formatDate(item.next_payment) : '—'}
                    </td>
                    <td className={tdClass}>
                      <span className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${badgeClass(item.status)}`}>
                        {STATUS_LABELS[item.status]}
                      </span>
                    </td>
                    <td className={`${tdClass} hidden text-ink-2 md:table-cell`}>{TYPE_LABELS[item.type]}</td>
                    <td className={`${tdClass} text-right`}>
                      <div className="inline-flex flex-wrap justify-end gap-1.5">
                        <button type="button" className={smallButtonClass} onClick={() => openEdit(item)}>
                          Edytuj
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

      {formOpen ? <SubscriptionFormModal subscription={editing} onClose={() => setFormOpen(false)} /> : null}
    </section>
  )
}

export { Register }
