export const TAB_IDS = ['upcoming', 'past', 'register', 'payments', 'action_log', 'rates', 'api'] as const
export type Tab = (typeof TAB_IDS)[number]

export type AppNavState = {
  tab: Tab
  selectedId: string | null
  selectedPaymentId: string | null
}

export const DEFAULT_NAV_STATE: AppNavState = {
  tab: 'upcoming',
  selectedId: null,
  selectedPaymentId: null,
}

export const parseNavState = (value: unknown): AppNavState => {
  if (!value || typeof value !== 'object') return DEFAULT_NAV_STATE
  const state = value as Record<string, unknown>
  const tab = TAB_IDS.includes(state.tab as Tab) ? (state.tab as Tab) : DEFAULT_NAV_STATE.tab
  const selectedId = typeof state.selectedId === 'string' && state.selectedId !== '' ? state.selectedId : null
  const selectedPaymentId =
    typeof state.selectedPaymentId === 'string' && state.selectedPaymentId !== '' ? state.selectedPaymentId : null
  if (selectedPaymentId) return { tab, selectedId: null, selectedPaymentId }
  return { tab, selectedId, selectedPaymentId: null }
}

export const sameNavState = (left: AppNavState, right: AppNavState): boolean =>
  left.tab === right.tab &&
  left.selectedId === right.selectedId &&
  left.selectedPaymentId === right.selectedPaymentId
