import { useEffect, useState } from 'react'
import { useAppStore } from '../store/appStore.ts'
import { errorMessage } from '../lib/records.ts'
import { actionLogEntityLabel, describeActionLog } from '../domain/actionLog.ts'
import { ACTION_LOG_ENTITIES, type ActionLogEntity } from '../domain/types.ts'
import {
  dangerButtonClass,
  formatDateTime,
  inputClass,
  primaryButtonClass,
  tableCardClass,
  tableClass,
  tableRowClass,
  tdClass,
  thClass,
} from './ui.ts'

type ActionLogPanelProps = {
  onSelectPayment: (id: string) => void
  onSelectPaymentEvent: (id: string) => void
}

const ActionLogPanel = ({ onSelectPayment, onSelectPaymentEvent }: ActionLogPanelProps) => {
  const actionLog = useAppStore((state) => state.actionLog)
  const subscriptions = useAppStore((state) => state.subscriptions)
  const payments = useAppStore((state) => state.payments)
  const loadActionLog = useAppStore((state) => state.loadActionLog)
  const updateActionLogEffectiveOn = useAppStore((state) => state.updateActionLogEffectiveOn)
  const revertAction = useAppStore((state) => state.revertAction)
  const [filter, setFilter] = useState<'all' | ActionLogEntity>('all')
  const [loading, setLoading] = useState(true)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [dateBusyId, setDateBusyId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    loadActionLog()
      .then(() => {
        if (!cancelled) setError(null)
      })
      .catch((caught) => {
        if (!cancelled) setError(errorMessage(caught))
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [loadActionLog])

  const refresh = async () => {
    setLoading(true)
    try {
      await loadActionLog()
      setError(null)
    } catch (caught) {
      setError(errorMessage(caught))
    } finally {
      setLoading(false)
    }
  }

  const entries = actionLog.filter((entry) => filter === 'all' || entry.entity === filter)

  const revert = async (id: string, title: string) => {
    if (!window.confirm(`Cofnąć akcję: ${title}?`)) return
    setError(null)
    setMessage(null)
    setBusyId(id)
    try {
      await revertAction(id)
      setMessage(`Cofnięto akcję: ${title}.`)
    } catch (caught) {
      setError(errorMessage(caught))
    } finally {
      setBusyId(null)
    }
  }

  const changeEffectiveOn = async (id: string, value: string) => {
    setError(null)
    setMessage(null)
    setDateBusyId(id)
    try {
      await updateActionLogEffectiveOn(id, value)
      setMessage('Zapisano datę obowiązywania.')
    } catch (caught) {
      setError(errorMessage(caught))
    } finally {
      setDateBusyId(null)
    }
  }

  const renderTitle = (entity: ActionLogEntity, entityId: string, title: string) => {
    if (entity === 'payment' && subscriptions.some((item) => item.id === entityId)) {
      return (
        <button
          type="button"
          onClick={() => onSelectPayment(entityId)}
          title="Pokaż płatność"
          className="text-left font-medium text-accent hover:underline"
        >
          {title}
        </button>
      )
    }
    if (entity === 'payment_event' && payments.some((item) => item.id === entityId)) {
      return (
        <button
          type="button"
          onClick={() => onSelectPaymentEvent(entityId)}
          title="Pokaż zdarzenie płatności"
          className="text-left font-medium text-accent hover:underline"
        >
          {title}
        </button>
      )
    }
    return <span className="font-medium">{title}</span>
  }

  let content = (
    <div className="overflow-x-auto">
      <table className={tableClass}>
        <thead>
          <tr>
            <th className={thClass}>Kiedy wpisano</th>
            <th className={thClass}>Obowiązuje od</th>
            <th className={thClass}>Zdarzenie</th>
            <th className={thClass}>Szczegóły</th>
            <th className={`${thClass} text-right`}>Akcja</th>
          </tr>
        </thead>
        <tbody>
          {entries.map((entry) => {
            const description = describeActionLog(entry)
            return (
              <tr key={entry.id} className={tableRowClass}>
                <td className={`${tdClass} whitespace-nowrap tabular-nums text-ink-2`}>
                  {formatDateTime(entry.created)}
                </td>
                <td className={`${tdClass} whitespace-nowrap`}>
                  <input
                    type="date"
                    aria-label="Obowiązuje od"
                    value={entry.effective_on}
                    disabled={dateBusyId === entry.id}
                    className={`${inputClass} w-auto py-1 text-xs`}
                    onChange={(event) => void changeEffectiveOn(entry.id, event.target.value)}
                  />
                </td>
                <td className={tdClass}>
                  {renderTitle(entry.entity, entry.entity_id, description.title)}
                </td>
                <td className={`${tdClass} whitespace-normal text-ink-2`}>{description.details}</td>
                <td className={`${tdClass} text-right`}>
                  <button
                    type="button"
                    className={dangerButtonClass}
                    onClick={() => void revert(entry.id, description.title)}
                    disabled={busyId === entry.id}
                  >
                    {busyId === entry.id ? '...' : 'Cofnij'}
                  </button>
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
  if (loading && actionLog.length === 0) {
    content = <p className="px-4 py-8 text-center text-sm text-ink-2">Ładowanie dziennika akcji...</p>
  } else if (entries.length === 0) {
    content = <p className="px-4 py-8 text-center text-sm text-ink-2">Brak wpisów w dzienniku akcji.</p>
  }

  return (
    <section className={tableCardClass}>
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-3 py-2">
        <div className="flex items-baseline gap-2">
          <h2 className="text-sm font-semibold text-ink">Dziennik akcji</h2>
          <span className="text-xs text-ink-2">
            {entries.length} z {actionLog.length} wpisów
          </span>
        </div>
        <div className="flex items-center gap-2">
          <label htmlFor="action-log-filter" className="sr-only">
            Rodzaj wpisu
          </label>
          <select
            id="action-log-filter"
            className={`${inputClass} w-auto py-1.5 text-xs`}
            value={filter}
            onChange={(event) => setFilter(event.target.value as 'all' | ActionLogEntity)}
          >
            <option value="all">Wszystkie wpisy</option>
            {ACTION_LOG_ENTITIES.map((entity) => (
              <option key={entity} value={entity}>
                {actionLogEntityLabel(entity)}
              </option>
            ))}
          </select>
          <button
            type="button"
            className={`${primaryButtonClass} px-3 py-1.5 text-xs`}
            onClick={() => void refresh()}
            disabled={loading}
          >
            Odśwież
          </button>
        </div>
      </div>

      {error ? <p className="border-b border-danger-line bg-danger-soft px-3 py-2 text-sm text-danger">{error}</p> : null}
      {message ? (
        <p className="border-b border-success-line bg-success-soft px-3 py-2 text-sm text-success">{message}</p>
      ) : null}

      {content}
    </section>
  )
}

export { ActionLogPanel }
