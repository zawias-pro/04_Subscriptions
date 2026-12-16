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
import { cardClass, dangerButtonClass, inputClass, primaryButtonClass, smallButtonClass } from './ui.ts'

type StatusFilter = 'all' | Status

const badgeClass = (status: Status): string => {
  if (status === 'active') return 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/50 dark:text-emerald-300'
  if (status === 'paused') return 'bg-amber-100 text-amber-800 dark:bg-amber-900/50 dark:text-amber-300'
  return 'bg-slate-200 text-slate-600 dark:bg-slate-800 dark:text-slate-400'
}

const monthlyLabel = (item: Subscription, convertedMonthly: number | null, baseCurrency: Subscription['currency']): string => {
  if (convertedMonthly !== null) return `${formatMoney(convertedMonthly, baseCurrency)} / mies.`
  if (item.currency === baseCurrency) return ''
  return 'brak kursu'
}

const Register = () => {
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
    <section className={cardClass}>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">Rejestr</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {filtered.length} z {subscriptions.length} pozycji
          </p>
        </div>
        <div className="flex items-center gap-2">
          <label htmlFor="status-filter" className="sr-only">
            Status
          </label>
          <select
            id="status-filter"
            className={`${inputClass} w-auto`}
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
          <button type="button" className={primaryButtonClass} onClick={openNew}>
            Dodaj pozycję
          </button>
        </div>
      </div>

      {actionError ? (
        <p className="mb-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300">
          {actionError}
        </p>
      ) : null}

      {filtered.length === 0 ? (
        <p className="rounded-xl border border-dashed border-slate-300 px-4 py-8 text-center text-sm text-slate-500 dark:border-slate-700 dark:text-slate-400">
          Brak pozycji w rejestrze.
        </p>
      ) : (
        <ul className="divide-y divide-slate-100 dark:divide-slate-800">
          {filtered.map((item) => {
            const convertedMonthly = monthlyCostInBase(item, baseCurrency, rates)
            return (
              <li key={item.id} className="flex flex-col gap-3 py-3 sm:flex-row sm:items-start sm:justify-between">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="font-semibold text-slate-900 dark:text-slate-100">{item.name}</p>
                    <span className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${badgeClass(item.status)}`}>
                      {STATUS_LABELS[item.status]}
                    </span>
                    <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                      {TYPE_LABELS[item.type]}
                    </span>
                  </div>
                  <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                    {cycleLabel(item.cycle_days, item.anchor)}. Następna płatność: {item.next_payment || 'brak daty'}.
                  </p>
                  {item.notes ? <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">{item.notes}</p> : null}
                </div>
                <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 sm:justify-end">
                  <div className="text-right">
                    <p className="font-semibold text-slate-900 dark:text-slate-100">
                      {item.estimated ? 'ok. ' : ''}
                      {formatMoney(item.amount, item.currency)}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {monthlyLabel(item, convertedMonthly, baseCurrency)}
                    </p>
                  </div>
                  <div className="flex gap-2">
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
                </div>
              </li>
            )
          })}
        </ul>
      )}

      {formOpen ? <SubscriptionFormModal subscription={editing} onClose={() => setFormOpen(false)} /> : null}
    </section>
  )
}

export { Register }
