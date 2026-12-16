import { useEffect } from 'react'
import { useAppStore } from './store/appStore.ts'
import { useOnlineStatus } from './hooks/useOnlineStatus.ts'
import { AuthForm } from './auth/AuthForm.tsx'
import { Dashboard } from './components/Dashboard.tsx'
import { ErrorBoundary } from './components/ErrorBoundary.tsx'

const App = () => {
  const isAuthChecked = useAppStore((state) => state.isAuthChecked)
  const authUser = useAppStore((state) => state.authUser)
  const initialize = useAppStore((state) => state.initialize)
  const online = useOnlineStatus()

  useEffect(() => {
    void initialize()
  }, [initialize])

  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState !== 'visible') return
      const state = useAppStore.getState()
      if (state.authUser && state.dataLoaded) void state.retryLoad()
    }
    document.addEventListener('visibilitychange', refresh)
    return () => document.removeEventListener('visibilitychange', refresh)
  }, [])

  const page = () => {
    if (!isAuthChecked) {
      return (
        <div className="flex min-h-dvh items-center justify-center bg-app text-sm text-ink-2">
          Sprawdzanie sesji...
        </div>
      )
    }
    return authUser ? <Dashboard /> : <AuthForm />
  }

  return (
    <>
      {!online ? (
        <div className="sticky top-0 z-50 bg-warning px-4 py-2 text-center text-sm font-medium text-on-warning">
          Brak połączenia z internetem. Aplikacja wymaga sieci, żeby odczytać i zapisać dane.
        </div>
      ) : null}
      <ErrorBoundary>{page()}</ErrorBoundary>
    </>
  )
}

export { App }
