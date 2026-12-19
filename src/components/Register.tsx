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
import { formatMoney, totalPaidInBase } from '../domain/money.ts'
import { cycleLabel } from '../domain/schedule.ts'
import {
  DEFAULT_REGISTER_SORT,
  parseRegisterSort,
  REGISTER_SORT_STORAGE_KEY,
  sortRegister,
  type RegisterSort,
  type RegisterSortKey,
  type SortDirection,
} from '../domain/registerSort.ts'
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

type SortHeaderProps = {
  label: string
  sortKey: RegisterSortKey
  activeKey: RegisterSortKey
  direction: SortDirection
  onSort: (key: RegisterSortKey) => void
  align?: 'left' | 'right'
  title?: string
  className?: string
}

const SortHeader = ({
  label,
  sortKey,
  activeKey,
  direction,
  onSort,
  align = 'left',
  title,
  className = '',
}: SortHeaderProps) => {
  const active = sortKey === activeKey
  let ariaSort: 'ascending' | 'descending' | 'none' = 'none'
  let indicator = '↕'
  if (active) {
    ariaSort = direction === 'asc' ? 'ascending' : 'descending'
    indicator = direction === 'asc' ? '▲' : '▼'
  }
  return (
    <th className={`${thClass} ${className}`} aria-sort={ariaSort}>
      <button
        type="button"
        onClick={() => onSort(sortKey)}
        title={title ?? `Sortuj po: ${label}`}
        className={`inline-flex w-full cursor-pointer items-center gap-1 text-left uppercase text-inherit transition hover:text-ink ${align === 'right' ? 'justify-end' : ''}`}
      >
        {label}
        <span aria-hidden="true" className={`text-[10px] ${active ? 'text-accent' : 'text-ink-3'}`}>
          {indicator}
        </span>
      </button>
    </th>
  )
}

type RegisterProps = {
  onSelect: (id: string) => void
}

const Register = ({ onSelect }: RegisterProps) => {
  const subscriptions = useAppStore((state) => state.subscriptions)
  const payments = useAppStore((state) => state.payments)
  const rates = useAppStore((state) => state.rates)
  const baseCurrency = useAppStore((state) => state.authUser?.base_currency ?? DEFAULT_BASE_CURRENCY)
  const deleteSubscription = useAppStore((state) => state.deleteSubscription)
  const [filter, setFilter] = useState<StatusFilter>('all')
  const [sort, setSort] = useState<RegisterSort>(() => {
    try {
      return parseRegisterSort(window.localStorage.getItem(REGISTER_SORT_STORAGE_KEY))
    } catch {
      return DEFAULT_REGISTER_SORT
    }
  })
  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState<Subscription | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)

  const filtered = subscriptions.filter((item) => filter === 'all' || item.status === filter)
  const rows = sortRegister(filtered, sort, baseCurrency, rates, payments)
  const totals = new Map(
    subscriptions.map((item) => [item.id, totalPaidInBase(payments, item.id, baseCurrency, rates)]),
  )
  const toggleSort = (key: RegisterSortKey) => {
    const next: RegisterSort =
      sort.key === key
        ? { key, direction: sort.direction === 'asc' ? 'desc' : 'asc' }
        : { key, direction: 'asc' }
    setSort(next)
    try {
      window.localStorage.setItem(REGISTER_SORT_STORAGE_KEY, JSON.stringify(next))
    } catch {
      // storage unavailable: sort still works for this session
    }
  }

  const openNew = () => {
    setEditing(null)
    setFormOpen(true)
  }

  const openEdit = (item: Subscription) => {
    setEditing(item)
    setFormOpen(true)
  }

  const remove = async (item: Subscription) => {
    if (!window.confirm(`Usunąć płatność „${item.name}”?`)) return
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
          <h2 className="text-sm font-semibold text-ink">Płatności</h2>
          <span className="text-xs text-ink-2">
            {filtered.length} z {subscriptions.length} płatności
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
            Dodaj płatność
          </button>
        </div>
      </div>

      {actionError ? <p className="border-b border-danger-line bg-danger-soft px-3 py-2 text-sm text-danger">{actionError}</p> : null}

      {filtered.length === 0 ? (
        <p className="px-4 py-8 text-center text-sm text-ink-2">Brak płatności.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className={tableClass}>
            <thead>
              <tr>
                <SortHeader
                  label="Nazwa"
                  sortKey="name"
                  activeKey={sort.key}
                  direction={sort.direction}
                  onSort={toggleSort}
                />
                <SortHeader
                  label="Kwota"
                  sortKey="amount"
                  activeKey={sort.key}
                  direction={sort.direction}
                  onSort={toggleSort}
                  align="right"
                  className="text-right"
                  title="Sortuj po kwocie w walucie bazowej"
                />
                <SortHeader
                  label="Suma"
                  sortKey="total"
                  activeKey={sort.key}
                  direction={sort.direction}
                  onSort={toggleSort}
                  align="right"
                  className="text-right"
                  title="Sortuj po sumie wszystkich wpłat w walucie bazowej"
                />
                <SortHeader
                  label="Cykl"
                  sortKey="cycle"
                  activeKey={sort.key}
                  direction={sort.direction}
                  onSort={toggleSort}
                  className="hidden md:table-cell"
                />
                <SortHeader
                  label="Następna"
                  sortKey="next_payment"
                  activeKey={sort.key}
                  direction={sort.direction}
                  onSort={toggleSort}
                  className="hidden sm:table-cell"
                />
                <SortHeader
                  label="Status"
                  sortKey="status"
                  activeKey={sort.key}
                  direction={sort.direction}
                  onSort={toggleSort}
                />
                <SortHeader
                  label="Typ"
                  sortKey="type"
                  activeKey={sort.key}
                  direction={sort.direction}
                  onSort={toggleSort}
                  className="hidden md:table-cell"
                />
                <th className={`${thClass} text-right`}>Akcje</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((item) => {
                return (
                  <tr key={item.id} className={tableRowClass}>
                    <td className={tdClass}>
                      <button
                        type="button"
                        onClick={() => onSelect(item.id)}
                        title="Pokaż płatność"
                        className="text-left font-medium text-accent hover:underline"
                      >
                        {item.name}
                      </button>
                    </td>
                    <td className={`${tdClass} text-right font-medium tabular-nums`}>
                      {item.estimated ? 'ok. ' : ''}
                      {formatMoney(item.amount, item.currency)}
                    </td>
                    <td className={`${tdClass} text-right tabular-nums text-ink-2`}>
                      {totals.get(item.id) === null ? '—' : formatMoney(totals.get(item.id) ?? 0, baseCurrency)}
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
