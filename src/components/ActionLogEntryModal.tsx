import { useState } from 'react'
import { Modal } from './Modal.tsx'
import { useAppStore } from '../store/appStore.ts'
import { describeActionLog } from '../domain/actionLog.ts'
import { errorMessage } from '../lib/records.ts'
import type { ActionLogEntry } from '../domain/types.ts'
import {
  dangerButtonClass,
  formatDateTime,
  inputClass,
  labelClass,
  primaryButtonClass,
  secondaryButtonClass,
} from './ui.ts'

type ActionLogEntryModalProps = {
  entry: ActionLogEntry
  onClose: () => void
  onChanged: () => Promise<void> | void
}

const ActionLogEntryModal = ({ entry, onClose, onChanged }: ActionLogEntryModalProps) => {
  const updateActionLogEffectiveOn = useAppStore((state) => state.updateActionLogEffectiveOn)
  const revertAction = useAppStore((state) => state.revertAction)
  const [effectiveOn, setEffectiveOn] = useState(entry.effective_on)
  const [busy, setBusy] = useState<'date' | 'revert' | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const description = describeActionLog(entry)

  const saveDate = async () => {
    setError(null)
    setMessage(null)
    setBusy('date')
    try {
      await updateActionLogEffectiveOn(entry.id, effectiveOn)
      await onChanged()
      setMessage('Zapisano datę obowiązywania.')
    } catch (caught) {
      setError(errorMessage(caught))
    } finally {
      setBusy(null)
    }
  }

  const revert = async () => {
    if (!window.confirm(`Cofnąć akcję: ${description.title}?`)) return
    setError(null)
    setMessage(null)
    setBusy('revert')
    try {
      await revertAction(entry.id)
      await onChanged()
      onClose()
    } catch (caught) {
      setError(errorMessage(caught))
    } finally {
      setBusy(null)
    }
  }

  return (
    <Modal title="Wpis zmiany" onClose={onClose} closeDisabled={busy !== null}>
      <div className="space-y-4">
        <div>
          <p className="font-semibold text-ink">{description.title}</p>
          <p className="mt-1 whitespace-pre-wrap text-sm text-ink-2">{description.details}</p>
          <p className="mt-2 text-xs text-ink-2">Wpisano: {formatDateTime(entry.created)}</p>
        </div>

        <div>
          <label htmlFor={`action-log-effective-on-${entry.id}`} className={labelClass}>
            Obowiązuje od
          </label>
          <input
            id={`action-log-effective-on-${entry.id}`}
            type="date"
            className={inputClass}
            value={effectiveOn}
            disabled={busy !== null}
            onChange={(event) => setEffectiveOn(event.target.value)}
          />
          <p className="mt-1 text-xs text-ink-2">
            Data na osi czasu płatności. Puste pole przywraca datę wpisu.
          </p>
        </div>

        {error ? (
          <p className="rounded-lg border border-danger-line bg-danger-soft px-3 py-2 text-sm text-danger">{error}</p>
        ) : null}
        {message ? (
          <p className="rounded-lg border border-success-line bg-success-soft px-3 py-2 text-sm text-success">
            {message}
          </p>
        ) : null}

        <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
          <button
            type="button"
            className={dangerButtonClass}
            onClick={() => void revert()}
            disabled={busy !== null}
          >
            {busy === 'revert' ? '...' : 'Cofnij akcję'}
          </button>
          <div className="flex gap-2">
            <button type="button" className={secondaryButtonClass} onClick={onClose} disabled={busy !== null}>
              Zamknij
            </button>
            <button
              type="button"
              className={primaryButtonClass}
              onClick={() => void saveDate()}
              disabled={busy !== null}
            >
              {busy === 'date' ? 'Zapisywanie...' : 'Zapisz datę'}
            </button>
          </div>
        </div>
      </div>
    </Modal>
  )
}

export { ActionLogEntryModal }
