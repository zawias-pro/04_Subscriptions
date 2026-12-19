import { useEffect, useState, type ReactNode } from 'react'
import { useAppStore } from '../store/appStore.ts'
import { DEFAULT_NAV_STATE, parseNavState, sameNavState, type AppNavState, type Tab } from '../domain/navigation.ts'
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
  const [nav, setNav] = useState<AppNavState>(() => parseNavState(window.history.state))
  const [menuOpen, setMenuOpen] = useState(false)
  const { tab, selectedId, selectedPaymentId } = nav
  const selected = selectedId ? subscriptions.find((item) => item.id === selectedId) ?? null : null
  const selectedPayment = selectedPaymentId
    ? payments.find((item) => item.id === selectedPaymentId) ?? null
    : null
  const inDetail = Boolean(selected || selectedPayment)
  useEffect(() => {
    window.history.replaceState(parseNavState(window.history.state), '')
    const onPopState = (event: PopStateEvent) => {
      setNav(parseNavState(event.state))
      setMenuOpen(false)
    }
    window.addEventListener('popstate', onPopState)
    return () => window.removeEventListener('popstate', onPopState)
  }, [])
  const navigate = (next: AppNavState) => {
    if (sameNavState(nav, next)) {
      setMenuOpen(false)
      return
    }
    window.history.pushState(next, '')
    setNav(next)
    setMenuOpen(false)
  }
  const goBack = () => {
    if (window.history.state && (parseNavState(window.history.state).selectedId || parseNavState(window.history.state).selectedPaymentId)) {
      window.history.back()
      return
    }
    navigate({ ...DEFAULT_NAV_STATE, tab })
  }
  const selectTab = (nextTab: Tab) => {
    navigate({ tab: nextTab, selectedId: null, selectedPaymentId: null })
  }
  const selectSubscription = (id: string) => {
    navigate({ tab, selectedId: id, selectedPaymentId: null })
  }
  const selectPaymentEvent = (id: string) => {
    navigate({ tab, selectedId: null, selectedPaymentId: id })
  }
  let detailContent: ReactNode = null
  if (selectedPayment) {
    detailContent = (
      <PaymentEventDetail
        key={selectedPayment.id}
        payment={selectedPayment}
        onBack={goBack}
        onSelectPayment={selectSubscription}
      />
    )
  } else if (selected) {
    detailContent = (
      <SubscriptionDetail
        subscription={selected}
        onBack={goBack}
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

  const sidebar = (
    <>
      <div>
        <div className="px-2 pb-4">
          <p className="text-xs font-semibold uppercase tracking-widest text-accent">04_Subscriptions</p>
          <h1 className="text-base font-bold text-ink">Płatności i zdarzenia</h1>
        </div>
        <nav aria-label="Sekcje aplikacji" className="flex flex-col gap-1">
          {TABS.map((item) => (
            <button
              key={item.id}
              type="button"
              aria-current={!inDetail && tab === item.id ? 'page' : undefined}
              onClick={() => selectTab(item.id)}
              className={
                !inDetail && tab === item.id
                  ? 'rounded-lg bg-accent px-3 py-2 text-left text-sm font-semibold text-on-fill shadow-sm'
                  : 'rounded-lg px-3 py-2 text-left text-sm font-medium text-ink-2 transition hover:bg-hover hover:text-ink'
              }
            >
              {item.label}
            </button>
          ))}
        </nav>
      </div>
      <div className="space-y-2 border-t border-line px-2 pt-3">
        <p className="truncate text-xs text-ink-2">{authUser?.email}</p>
        <div className="flex items-center justify-between gap-2">
          <ThemeToggle />
          <button
            type="button"
            onClick={logout}
            className="rounded-lg border border-line-strong bg-surface px-3 py-1.5 text-sm font-medium text-ink transition hover:bg-hover"
          >
            Wyloguj
          </button>
        </div>
      </div>
    </>
  )

  return (
    <div className="min-h-dvh bg-app lg:flex">
      <aside className="hidden lg:sticky lg:top-0 lg:flex lg:h-dvh lg:w-60 lg:shrink-0 lg:flex-col lg:justify-between lg:border-r lg:border-line lg:bg-surface lg:px-3 lg:py-4">
        {sidebar}
      </aside>

      {menuOpen ? (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="Menu">
          <button
            type="button"
            aria-label="Zamknij menu"
            className="absolute inset-0 bg-backdrop"
            onClick={() => setMenuOpen(false)}
          />
          <aside className="relative flex h-full w-72 max-w-[85vw] flex-col justify-between bg-surface px-3 py-4 shadow-xl">
            {sidebar}
          </aside>
        </div>
      ) : null}

      <div className="min-w-0 flex-1">
        <header className="sticky top-0 z-40 flex items-center gap-3 border-b border-line bg-surface px-4 py-3 lg:hidden">
          <button
            type="button"
            onClick={() => setMenuOpen(true)}
            aria-label="Otwórz menu"
            className="rounded-lg border border-line-strong bg-surface px-3 py-1.5 text-sm font-medium text-ink transition hover:bg-hover"
          >
            Menu
          </button>
          <div className="min-w-0">
            <p className="text-xs font-semibold uppercase tracking-widest text-accent">04_Subscriptions</p>
            <p className="truncate text-sm font-bold text-ink">Płatności i zdarzenia</p>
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
    </div>
  )
}

export { Dashboard }
