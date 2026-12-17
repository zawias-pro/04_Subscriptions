import { useEffect, useState, type FormEvent } from 'react'
import { useAppStore } from '../store/appStore.ts'
import { errorMessage } from '../lib/records.ts'
import type { ApiToken } from '../domain/types.ts'
import {
  cardClass,
  dangerButtonClass,
  inputClass,
  labelClass,
  primaryButtonClass,
  secondaryButtonClass,
  tableCardClass,
  tableClass,
  tableRowClass,
  tdClass,
  thClass,
} from './ui.ts'

const formatTimestamp = (value: string): string => {
  if (!value) return '—'
  return new Intl.DateTimeFormat('pl-PL', { dateStyle: 'short', timeStyle: 'short' }).format(
    new Date(value.replace(' ', 'T')),
  )
}

const ApiTokensPanel = () => {
  const apiTokens = useAppStore((state) => state.apiTokens)
  const loadApiTokens = useAppStore((state) => state.loadApiTokens)
  const createToken = useAppStore((state) => state.createApiToken)
  const revokeToken = useAppStore((state) => state.deleteApiToken)
  const [name, setName] = useState('')
  const [createdToken, setCreatedToken] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [busyId, setBusyId] = useState<string | null>(null)
  const mcpUrl = `${window.location.origin}/mcp`

  useEffect(() => {
    void loadApiTokens().catch((loadError) => setError(errorMessage(loadError)))
  }, [loadApiTokens])

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setError(null)
    setMessage(null)
    if (!name.trim()) {
      setError('Nazwa tokenu jest wymagana.')
      return
    }
    setBusy(true)
    try {
      const token = await createToken(name)
      setCreatedToken(token)
      setName('')
    } catch (createError) {
      setError(errorMessage(createError))
    } finally {
      setBusy(false)
    }
  }

  const copyToken = async () => {
    if (!createdToken) return
    setError(null)
    setMessage(null)
    try {
      await navigator.clipboard.writeText(createdToken)
      setMessage('Skopiowano token do schowka.')
    } catch {
      setError('Nie udało się skopiować tokenu. Zaznacz go i skopiuj ręcznie.')
    }
  }

  const revoke = async (token: ApiToken) => {
    if (!window.confirm(`Unieważnić token „${token.name}”? Klient z tym tokenem straci dostęp.`)) return
    setError(null)
    setMessage(null)
    setBusyId(token.id)
    try {
      await revokeToken(token.id)
    } catch (revokeError) {
      setError(errorMessage(revokeError))
    } finally {
      setBusyId(null)
    }
  }

  return (
    <div className="space-y-4">
      <section className={cardClass}>
        <h2 className="text-base font-semibold text-ink">Tokeny API i MCP</h2>
        <p className="mt-1 text-sm text-ink-2">
          Token służy do zdalnego MCP pod adresem <code className="break-all font-mono">{mcpUrl}</code> z nagłówkiem{' '}
          <code className="font-mono">Authorization: Bearer &lt;token&gt;</code>. Ma pełny dostęp do Twojego konta i jest
          pokazywany tylko raz.
        </p>
        <form onSubmit={(event) => void submit(event)} className="mt-4 flex max-w-xl flex-wrap items-end gap-2">
          <div className="min-w-[220px] flex-1">
            <label htmlFor="api-token-name" className={labelClass}>
              Nazwa tokenu
            </label>
            <input
              id="api-token-name"
              maxLength={100}
              className={inputClass}
              placeholder="np. Hermes"
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
          </div>
          <button type="submit" className={primaryButtonClass} disabled={busy}>
            {busy ? 'Tworzenie...' : 'Utwórz token'}
          </button>
        </form>

        {error ? (
          <p className="mt-3 rounded-lg border border-danger-line bg-danger-soft px-3 py-2 text-sm text-danger">
            {error}
          </p>
        ) : null}
        {message ? (
          <p className="mt-3 rounded-lg border border-success-line bg-success-soft px-3 py-2 text-sm text-success">
            {message}
          </p>
        ) : null}

        {createdToken ? (
          <div className="mt-4 rounded-xl border border-line bg-surface-2 px-4 py-3">
            <p className="text-sm font-semibold text-ink">Nowy token</p>
            <p className="mt-1 text-xs text-ink-2">
              Skopiuj go teraz do konfiguracji klienta MCP. Po zamknięciu komunikatu nie będzie można go ponownie
              zobaczyć.
            </p>
            <code className="mt-2 block select-all overflow-x-auto rounded-lg border border-line bg-surface px-3 py-2 font-mono text-sm text-ink">
              {createdToken}
            </code>
            <div className="mt-2 flex justify-end">
              <button type="button" className={secondaryButtonClass} onClick={() => void copyToken()}>
                Kopiuj token
              </button>
            </div>
          </div>
        ) : null}
      </section>

      <section className={tableCardClass}>
        <div className="flex items-baseline gap-2 border-b border-line px-3 py-2">
          <h2 className="text-sm font-semibold text-ink">Aktywne tokeny</h2>
          <span className="text-xs text-ink-2">{apiTokens.length} tokenów</span>
        </div>
        {apiTokens.length === 0 ? (
          <p className="px-4 py-8 text-center text-sm text-ink-2">Brak tokenów API.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className={tableClass}>
              <thead>
                <tr>
                  <th className={thClass}>Nazwa</th>
                  <th className={thClass}>Utworzony</th>
                  <th className={thClass}>Ostatnio użyty</th>
                  <th className={`${thClass} text-right`}>Akcje</th>
                </tr>
              </thead>
              <tbody>
                {apiTokens.map((token) => (
                  <tr key={token.id} className={tableRowClass}>
                    <td className={`${tdClass} font-medium`}>{token.name}</td>
                    <td className={`${tdClass} tabular-nums text-ink-2`}>{formatTimestamp(token.created)}</td>
                    <td className={`${tdClass} tabular-nums text-ink-2`}>{formatTimestamp(token.last_used_at)}</td>
                    <td className={`${tdClass} text-right`}>
                      <button
                        type="button"
                        className={dangerButtonClass}
                        onClick={() => void revoke(token)}
                        disabled={busyId === token.id}
                      >
                        {busyId === token.id ? '...' : 'Unieważnij'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  )
}

export { ApiTokensPanel }
