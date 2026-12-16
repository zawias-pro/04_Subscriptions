import { useTheme } from '../hooks/useTheme.ts'

const ThemeToggle = () => {
  const { theme, toggle } = useTheme()
  const label = theme === 'dark' ? 'Włącz tryb jasny' : 'Włącz tryb ciemny'

  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={label}
      title={label}
      className="inline-flex items-center gap-1.5 rounded-lg border border-line-strong bg-surface px-2.5 py-1.5 text-sm font-medium text-ink transition hover:bg-hover"
    >
      <span aria-hidden="true">{theme === 'dark' ? '☀' : '☾'}</span>
      <span className="hidden sm:inline">{theme === 'dark' ? 'Jasny' : 'Ciemny'}</span>
    </button>
  )
}

export { ThemeToggle }
