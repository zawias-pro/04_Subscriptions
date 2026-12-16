import { Component, type ReactNode } from 'react'

type ErrorBoundaryProps = {
  children: ReactNode
}

type ErrorBoundaryState = {
  message: string | null
}

class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { message: null }

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    return { message: error instanceof Error ? error.message : 'Nieznany błąd' }
  }

  render() {
    if (this.state.message) {
      return (
        <div className="flex min-h-dvh items-center justify-center bg-app px-4">
          <div className="max-w-md rounded-2xl border border-danger-line bg-surface p-6 text-center shadow-sm">
            <h1 className="text-lg font-bold text-ink">Nie udało się wyświetlić aplikacji</h1>
            <p className="mt-2 break-words text-sm text-danger">{this.state.message}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-4 rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-on-fill transition hover:bg-accent-hover"
            >
              Odśwież
            </button>
          </div>
        </div>
      )
    }
    return this.props.children
  }
}

export { ErrorBoundary }
