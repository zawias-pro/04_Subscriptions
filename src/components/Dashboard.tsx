import { useState } from 'react'
import { useAppStore } from '../store/appStore.ts'
import { errorMessage } from '../lib/records.ts'
import { DEFAULT_BASE_CURRENCY, PRESET_CURRENCIES, type Currency } from '../domain/types.ts'
import { SummaryCards } from './SummaryCards.tsx'
import { UpcomingPayments } from './UpcomingPayments.tsx'
import { PastPayments } from './PastPayments.tsx'
import { Register } from './Register.tsx'
import { RatesPanel } from './RatesPanel.tsx'
import { ThemeToggle } from './ThemeToggle.tsx'
import { inputClass } from './ui.ts'

type Tab = 'upcoming' | 'past' | 'register' | 'rates'

const TABS: Array<{ id: Tab; label: string }> = [
  { id: 'upcoming', label: 'Nadchodzące' },
  { id: 'past', label: 'Przeszłe' },
  { id: 'register', label: 'Rejestr' },
  { id: 'rates', label: 'Kursy walut' },
]

const Dashboard = () => {
  const authUser = useAppStore((state) => state.authUser)
  const rates = useAppStore((state) => state.rates)
  const dataLoaded = useAppStore((state) => state.dataLoaded)
  const error = useAppStore((state) => state.error)
  const clearError = useAppStore((state) => state.clearError)
  const reportError = useAppStore((state) => state.reportError)
  const setBaseCurrency = useAppStore((state) => state.setBaseCurrency)
  const logout = useAppStore((state) => state.logout)
  const [tab, setTab] = useState<Tab>('upcoming')
  const [isChangingBase, setIsChangingBase] = useState(false)
  const baseCurrency = authUser?.base_currency ?? DEFAULT_BASE_CURRENCY
  const currencyOptions = Array.from(new Set([...PRESET_CURRENCIES, ...rates.map((rate) => rate.code), baseCurrency]))

  const changeBase = async (currency: Currency) => {
    if (currency === baseCurrency) return
    if (rates.length > 0) {
      const known = rates.some((rate) => rate.code === currency)
      if (!known) {
        reportError(`Najpierw ustaw kurs dla ${currency} w zakładce Kursy walut, potem zmień walutę bazową.`)
        return
      }
      const confirmed = window.confirm(
        `Zmiana waluty bazowej na ${currency} przeliczy zapisane kursy względem nowej waluty. Kontynuować?`,
      )
      if (!confirmed) return
    }
    setIsChangingBase(true)
    try {
      await setBaseCurrency(currency)
    } catch (changeError) {
      reportError(errorMessage(changeError))
    } finally {
      setIsChangingBase(false)
    }
  }

  return (
    <div className="min-h-dvh bg-app">
      <header className="sticky top-0 z-40 border-b border-line bg-surface backdrop-blur">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-widest text-accent">
              04_Subscriptions
            </p>
            <h1 className="text-lg font-bold text-ink">Subskrypcje i płatności</h1>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <label htmlFor="base-currency" className="text-xs font-medium text-ink-2">
              Waluta bazowa
            </label>
            <select
              id="base-currency"
              className={`${inputClass} w-auto py-1.5`}
              value={baseCurrency}
              disabled={isChangingBase}
              onChange={(event) => void changeBase(event.target.value)}
            >
              {currencyOptions.map((code) => (
                <option key={code} value={code}>
                  {code}
                </option>
              ))}
            </select>
            <ThemeToggle />
            <span className="hidden text-sm text-ink-2 sm:inline">{authUser?.email}</span>
            <button
              type="button"
              onClick={logout}
              className="rounded-lg border border-line-strong bg-surface px-3 py-1.5 text-sm font-medium text-ink transition hover:bg-hover"
            >
              Wyloguj
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-5 px-4 py-6">
        {error ? (
          <div className="flex items-start justify-between gap-3 rounded-xl border border-danger-line bg-danger-soft px-4 py-3 text-sm text-danger">
            <p>{error}</p>
            <button type="button" onClick={clearError} className="font-semibold" aria-label="Zamknij komunikat błędu">
              ×
            </button>
          </div>
        ) : null}
        {!dataLoaded ? (
          <p className="py-16 text-center text-sm text-ink-2">Ładowanie danych...</p>
        ) : (
          <>
            <nav
              aria-label="Sekcje aplikacji"
              className="flex gap-1 overflow-x-auto rounded-xl border border-line bg-surface p-1 shadow-sm"
            >
              {TABS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  aria-current={tab === item.id ? 'page' : undefined}
                  onClick={() => setTab(item.id)}
                  className={
                    tab === item.id
                      ? 'shrink-0 rounded-lg bg-accent px-3 py-2 text-sm font-semibold text-on-fill shadow-sm sm:px-4'
                      : 'shrink-0 rounded-lg px-3 py-2 text-sm font-medium text-ink-2 transition hover:bg-hover sm:px-4'
                  }
                >
                  {item.label}
                </button>
              ))}
            </nav>

            {tab === 'upcoming' ? (
              <div className="space-y-5">
                <SummaryCards />
                <UpcomingPayments />
              </div>
            ) : null}
            {tab === 'past' ? <PastPayments /> : null}
            {tab === 'register' ? <Register /> : null}
            {tab === 'rates' ? <RatesPanel /> : null}
          </>
        )}
      </main>
    </div>
  )
}

export { Dashboard }
