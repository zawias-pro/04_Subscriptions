import { useState, type ReactNode } from 'react'
import { useAppStore } from '../store/appStore.ts'
import { SummaryCards } from './SummaryCards.tsx'
import { UpcomingPayments } from './UpcomingPayments.tsx'
import { PastPayments } from './PastPayments.tsx'
import { PaymentRegister } from './PaymentRegister.tsx'
import { Register } from './Register.tsx'
import { ActionLogPanel } from './ActionLogPanel.tsx'
import { RatesPanel } from './RatesPanel.tsx'
import { ApiTokensPanel } from './ApiTokensPanel.tsx'
import { SubscriptionDetail } from './SubscriptionDetail.tsx'
import { PaymentEventDetail } from './PaymentEventDetail.tsx'
import { ThemeToggle } from './ThemeToggle.tsx'

type Tab = 'upcoming' | 'past' | 'payments' | 'register' | 'action_log' | 'rates' | 'api'

const TABS: Array<{ id: Tab; label: string }> = [
  { id: 'upcoming', label: 'Nadchodzące' },
  { id: 'past', label: 'Ostatnie zdarzenia' },
  { id: 'register', label: 'Płatności' },
  { id: 'payments', label: 'Zdarzenia płatności' },
  { id: 'action_log', label: 'Dziennik akcji' },
  { id: 'rates', label: 'Kursy walut' },
  { id: 'api', label: 'API' },
]

const Dashboard = () => {
  const authUser = useAppStore((state) => state.authUser)
  const subscriptions = useAppStore((state) => state.subscriptions)
  const payments = useAppStore((state) => state.payments)
  const dataLoaded = useAppStore((state) => state.dataLoaded)
  const error = useAppStore((state) => state.error)
  const clearError = useAppStore((state) => state.clearError)
  const retryLoad = useAppStore((state) => state.retryLoad)
  const logout = useAppStore((state) => state.logout)
  const [tab, setTab] = useState<Tab>('upcoming')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [selectedPaymentId, setSelectedPaymentId] = useState<string | null>(null)
  const selected = selectedId ? subscriptions.find((item) => item.id === selectedId) ?? null : null
  const selectedPayment = selectedPaymentId
    ? payments.find((item) => item.id === selectedPaymentId) ?? null
    : null
  const inDetail = Boolean(selected || selectedPayment)
  const selectTab = (nextTab: Tab) => {
    setSelectedId(null)
    setSelectedPaymentId(null)
    setTab(nextTab)
  }
  const selectSubscription = (id: string) => {
    setSelectedPaymentId(null)
    setSelectedId(id)
  }
  const selectPaymentEvent = (id: string) => {
    setSelectedId(null)
    setSelectedPaymentId(id)
  }
  let detailContent: ReactNode = null
  if (selectedPayment) {
    detailContent = (
      <PaymentEventDetail
        key={selectedPayment.id}
        payment={selectedPayment}
        onBack={() => setSelectedPaymentId(null)}
        onSelectPayment={selectSubscription}
      />
    )
  } else if (selected) {
    detailContent = (
      <SubscriptionDetail
        subscription={selected}
        onBack={() => setSelectedId(null)}
        onSelectPaymentEvent={selectPaymentEvent}
      />
    )
  }
  let notLoaded = <p className="py-16 text-center text-sm text-ink-2">Ładowanie danych...</p>
  if (error) {
    notLoaded = (
      <div className="mx-auto max-w-md rounded-xl border border-danger-line bg-danger-soft px-4 py-6 text-center text-sm text-danger">
        <p>{error}</p>
        <button
          type="button"
          onClick={() => void retryLoad()}
          className="mt-3 rounded-lg bg-accent px-4 py-2 font-semibold text-on-fill transition hover:bg-accent-hover"
        >
          Ponów
        </button>
      </div>
    )
  }

  return (
    <div className="min-h-dvh bg-app">
      <header className="sticky top-0 z-40 border-b border-line bg-surface backdrop-blur">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-widest text-accent">04_Subscriptions</p>
            <h1 className="text-lg font-bold text-ink">Płatności i zdarzenia płatności</h1>
          </div>
          <div className="flex flex-wrap items-center gap-2">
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
        {error && dataLoaded ? (
          <div className="flex items-start justify-between gap-3 rounded-xl border border-danger-line bg-danger-soft px-4 py-3 text-sm text-danger">
            <p>{error}</p>
            <button type="button" onClick={clearError} className="font-semibold" aria-label="Zamknij komunikat błędu">
              ×
            </button>
          </div>
        ) : null}
        {!dataLoaded ? (
          notLoaded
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
                  aria-current={!inDetail && tab === item.id ? 'page' : undefined}
                  onClick={() => selectTab(item.id)}
                  className={
                    !inDetail && tab === item.id
                      ? 'shrink-0 rounded-lg bg-accent px-3 py-2 text-sm font-semibold text-on-fill shadow-sm sm:px-4'
                      : 'shrink-0 rounded-lg px-3 py-2 text-sm font-medium text-ink-2 transition hover:bg-hover hover:text-ink sm:px-4'
                  }
                >
                  {item.label}
                </button>
              ))}
            </nav>

            {inDetail && detailContent ? (
              detailContent
            ) : (
              <>
                {tab === 'upcoming' ? (
                  <div className="space-y-4">
                    <SummaryCards />
                    <UpcomingPayments onSelect={selectSubscription} />
                  </div>
                ) : null}
                {tab === 'past' ? (
                  <PastPayments onSelect={selectSubscription} onSelectPaymentEvent={selectPaymentEvent} />
                ) : null}
                {tab === 'payments' ? (
                  <PaymentRegister onSelect={selectSubscription} onSelectPaymentEvent={selectPaymentEvent} />
                ) : null}
                {tab === 'register' ? <Register onSelect={selectSubscription} /> : null}
                {tab === 'action_log' ? (
                  <ActionLogPanel
                    onSelectPayment={selectSubscription}
                    onSelectPaymentEvent={selectPaymentEvent}
                  />
                ) : null}
                {tab === 'rates' ? <RatesPanel /> : null}
                {tab === 'api' ? <ApiTokensPanel /> : null}
              </>
            )}
          </>
        )}
      </main>
    </div>
  )
}

export { Dashboard }
