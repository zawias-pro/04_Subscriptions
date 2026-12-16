import { useEffect } from 'react'
import { useAppStore } from './store/appStore.ts'
import { useOnlineStatus } from './hooks/useOnlineStatus.ts'
import { AuthForm } from './auth/AuthForm.tsx'
import { Dashboard } from './components/Dashboard.tsx'

const App = () => {
  const isAuthChecked = useAppStore((state) => state.isAuthChecked)
  const authUser = useAppStore((state) => state.authUser)
  const initialize = useAppStore((state) => state.initialize)
  const online = useOnlineStatus()

  useEffect(() => {
    void initialize()
  }, [initialize])

  const page = () => {
    if (!isAuthChecked) {
      return (
        <div className="flex min-h-dvh items-center justify-center bg-slate-50 text-sm text-slate-500 dark:bg-slate-950 dark:text-slate-400">
          Sprawdzanie sesji...
        </div>
      )
    }
    return authUser ? <Dashboard /> : <AuthForm />
  }

  return (
    <>
      {!online ? (
        <div className="sticky top-0 z-50 bg-amber-500 px-4 py-2 text-center text-sm font-medium text-amber-950">
          Brak połączenia z internetem. Aplikacja wymaga sieci, żeby odczytać i zapisać dane.
        </div>
      ) : null}
      {page()}
    </>
  )
}

export { App }
