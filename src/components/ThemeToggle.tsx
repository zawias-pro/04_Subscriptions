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
      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm font-medium text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
    >
      <span aria-hidden="true">{theme === 'dark' ? '☀' : '☾'}</span>
      <span className="hidden sm:inline">{theme === 'dark' ? 'Jasny' : 'Ciemny'}</span>
    </button>
  )
}

export { ThemeToggle }
