import type { Status } from '../domain/types.ts'

export const inputClass =
  'w-full rounded-lg border border-line-strong bg-surface px-3 py-2 text-sm text-ink outline-none transition focus:border-accent focus:ring-2 focus:ring-focus-ring disabled:bg-surface-2 disabled:text-ink-3'

export const labelClass = 'mb-1 block text-sm font-medium text-ink'

export const fieldErrorClass = 'mt-1 text-xs text-danger'

export const primaryButtonClass =
  'inline-flex items-center justify-center rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-on-fill transition hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-60'

export const secondaryButtonClass =
  'inline-flex items-center justify-center rounded-lg border border-line-strong bg-surface px-3 py-2 text-sm font-medium text-ink transition hover:bg-hover disabled:cursor-not-allowed disabled:opacity-60'

export const smallButtonClass =
  'inline-flex items-center justify-center rounded-md border border-line-strong bg-surface px-2.5 py-0 text-xs font-medium leading-4 text-ink transition hover:bg-hover disabled:cursor-not-allowed disabled:opacity-60'

export const dangerButtonClass =
  'inline-flex items-center justify-center rounded-md border border-danger-line bg-surface px-2.5 py-0 text-xs font-medium leading-4 text-danger transition hover:bg-danger-soft disabled:cursor-not-allowed disabled:opacity-60'

export const cardClass =
  'rounded-2xl border border-line bg-surface p-4 shadow-sm sm:p-5'

export const tableCardClass = 'overflow-hidden rounded-2xl border border-line bg-surface shadow-sm'

export const tableClass = 'w-full border-collapse text-left text-xs sm:text-sm'

export const thClass =
  'whitespace-nowrap border-b border-line bg-surface-2 px-2 py-2 text-[11px] font-semibold uppercase tracking-wide text-ink-2 sm:px-3'

export const tdClass = 'whitespace-nowrap px-2 py-1.5 align-middle text-ink sm:px-3'

export const tableRowClass = 'border-b border-line last:border-b-0 hover:bg-hover'

export const formatDate = (iso: string): string =>
  new Intl.DateTimeFormat('pl-PL', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'UTC' }).format(
    new Date(`${iso}T00:00:00Z`),
  )

export const formatDateTime = (value: string): string => {
  const iso = value.includes('T') ? value : value.replace(' ', 'T')
  return new Intl.DateTimeFormat('pl-PL', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Europe/Warsaw',
  }).format(new Date(iso))
}

export const badgeClass = (status: Status): string => {
  if (status === 'active') return 'bg-success-soft text-success'
  if (status === 'paused') return 'bg-warning-soft text-warning'
  return 'bg-surface-2 text-ink-2'
}
