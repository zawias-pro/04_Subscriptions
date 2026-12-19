import { useState } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { Modal } from './Modal.tsx'
import { fieldErrorClass, formatDate, inputClass, labelClass, primaryButtonClass, secondaryButtonClass } from './ui.ts'
import { useAppStore } from '../store/appStore.ts'
import { errorMessage } from '../lib/records.ts'
import { needsPastDueDecision, skipPastDue, type PastDuePolicy } from '../domain/operations.ts'
import {
  anchorLabel,
  cycleLabel,
  defaultLeadDays,
  effectiveCycleDays,
  formatAnchor,
  isDateAlignedWithAnchor,
  isValidIsoDate,
  parseAnchor,
  todayIsoDate,
  type AnchorSpec,
} from '../domain/schedule.ts'
import {
  DEFAULT_BASE_CURRENCY,
  PRESET_CURRENCIES,
  STATUSES,
  STATUS_LABELS,
  SUBSCRIPTION_TYPES,
  TYPE_LABELS,
  type Subscription,
  type SubscriptionInput,
} from '../domain/types.ts'

const ANCHOR_KINDS = ['cycle', 'month', 'quarter', 'year'] as const
const OFFSET_LIMITS = {
  month: { min: -1, max: 30 },
  quarter: { min: -1, max: 91 },
  year: { min: -1, max: 365 },
} as const

const subscriptionFormSchema = z
  .object({
    name: z.string().trim().min(1, 'Nazwa jest wymagana').max(200, 'Maksymalnie 200 znaków'),
    amount: z.number({ error: 'Podaj kwotę' }).finite('Podaj kwotę').min(0.01, 'Kwota musi być co najmniej 0,01'),
    currency: z.string().regex(/^[A-Z]{3}$/, 'Wybierz walutę'),
    cycle_days: z
      .number({ error: 'Podaj cykl' })
      .int('Cykl musi być liczbą całkowitą')
      .min(1, 'Cykl musi być większy od 0')
      .max(3660, 'Maksymalnie 3660'),
    anchorKind: z.enum(ANCHOR_KINDS),
    anchorValue: z
      .number({ error: 'Podaj liczbę' })
      .int('Podaj liczbę całkowitą')
      .min(-1, 'Minimum -1')
      .max(365, 'Maksymalnie 365'),
    next_payment: z
      .string()
      .refine((value) => value === '' || isValidIsoDate(value), 'Podaj poprawną datę'),
    end_date: z
      .string()
      .refine((value) => value === '' || isValidIsoDate(value), 'Podaj poprawną datę'),
    effective_on: z
      .string()
      .refine((value) => value === '' || isValidIsoDate(value), 'Podaj poprawną datę obowiązywania'),
    status: z.enum(STATUSES),
    type: z.enum(SUBSCRIPTION_TYPES),
    lead_days: z.string().refine((value) => {
      const trimmed = value.trim()
      if (trimmed === '') return true
      const days = Number(trimmed)
      return /^\d+$/.test(trimmed) && Number.isInteger(days) && days >= 0 && days <= 3660
    }, 'Podaj liczbę całkowitą od 0 do 3660 lub zostaw puste'),
    estimated: z.boolean(),
    notes: z.string().max(2000, 'Maksymalnie 2000 znaków'),
  })
  .superRefine((values, ctx) => {
    if (values.anchorKind !== 'cycle') {
      const limit = OFFSET_LIMITS[values.anchorKind]
      if (!Number.isInteger(values.anchorValue)) return
      if (values.anchorValue < limit.min || values.anchorValue > limit.max) {
        ctx.addIssue({
          code: 'custom',
          path: ['anchorValue'],
          message: `Offset musi być od ${limit.min} do ${limit.max}.`,
        })
        return
      }
    }
    if (values.end_date !== '' && values.next_payment !== '' && values.end_date < values.next_payment) {
      ctx.addIssue({
        code: 'custom',
        path: ['end_date'],
        message: 'Data zakończenia nie może być wcześniejsza niż następna płatność.',
      })
    }
    if (values.next_payment === '') return
    const anchor = formatAnchor(toAnchorSpec(values.anchorKind, values.anchorValue))
    if (!isDateAlignedWithAnchor(values.next_payment, anchor)) {
      ctx.addIssue({
        code: 'custom',
        path: ['next_payment'],
        message: `Data musi być zgodna z kotwicą: ${anchorLabel(anchor)}.`,
      })
    }
  })

type FormValues = z.infer<typeof subscriptionFormSchema>

const toAnchorSpec = (kind: FormValues['anchorKind'], value: number): AnchorSpec => {
  if (kind === 'month') return { kind: 'month', offset: value }
  if (kind === 'quarter') return { kind: 'quarter', offset: value }
  if (kind === 'year') return { kind: 'year', offset: value }
  return { kind: 'cycle' }
}

const anchorValueFromSpec = (spec: AnchorSpec): number => {
  if (spec.kind === 'month' || spec.kind === 'quarter' || spec.kind === 'year') return spec.offset
  return 0
}

const formAnchorKind = (spec: AnchorSpec): FormValues['anchorKind'] => {
  if (spec.kind === 'month' || spec.kind === 'quarter' || spec.kind === 'year') return spec.kind
  return 'cycle'
}

type SubscriptionFormModalProps = {
  subscription: Subscription | null
  onClose: () => void
}

const SubscriptionFormModal = ({ subscription, onClose }: SubscriptionFormModalProps) => {
  const saveSubscription = useAppStore((state) => state.saveSubscription)
  const baseCurrency = useAppStore((state) => state.authUser?.base_currency ?? DEFAULT_BASE_CURRENCY)
  const rates = useAppStore((state) => state.rates)
  const [submitError, setSubmitError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [pendingPastDue, setPendingPastDue] = useState<{
    input: SubscriptionInput
    nextPayment: string
    effectiveOn: string
  } | null>(null)
  const currencyOptions = Array.from(
    new Set([
      ...PRESET_CURRENCIES,
      ...rates.map((rate) => rate.code),
      baseCurrency,
      subscription?.currency ?? baseCurrency,
    ]),
  )

  const initialSpec: AnchorSpec = subscription ? parseAnchor(subscription.anchor) : { kind: 'cycle' }
  const initialAnchorKind = formAnchorKind(initialSpec)
  const initialAnchorValue = anchorValueFromSpec(initialSpec)
  const initialCycleDays = initialSpec.kind === 'plusDays' ? initialSpec.days : (subscription?.cycle_days ?? 30)

  const {
    register,
    control,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({
    resolver: zodResolver(subscriptionFormSchema),
    defaultValues: subscription
      ? {
          name: subscription.name,
          amount: subscription.amount,
          currency: subscription.currency,
          cycle_days: initialCycleDays,
          anchorKind: initialAnchorKind,
          anchorValue: initialAnchorValue,
          next_payment: subscription.next_payment,
          end_date: subscription.end_date,
          effective_on: todayIsoDate(),
          status: subscription.status,
          type: subscription.type,
          lead_days: subscription.lead_days < 0 ? '' : String(subscription.lead_days),
          estimated: subscription.estimated,
          notes: subscription.notes,
        }
      : {
          name: '',
          amount: 0,
          currency: baseCurrency,
          cycle_days: 30,
          anchorKind: initialAnchorKind,
          anchorValue: initialAnchorValue,
          next_payment: '',
          end_date: '',
          effective_on: todayIsoDate(),
          status: 'active',
          type: 'subscription',
          lead_days: '',
          estimated: false,
          notes: '',
        },
  })

  const anchorKind = useWatch({ control, name: 'anchorKind' })
  const anchorValue = useWatch({ control, name: 'anchorValue' })
  const cycleDaysInput = useWatch({ control, name: 'cycle_days' })
  let selectedAnchor = ''
  if (anchorKind !== 'cycle' && Number.isInteger(anchorValue)) {
    const limit = OFFSET_LIMITS[anchorKind]
    if (anchorValue >= limit.min && anchorValue <= limit.max) {
      selectedAnchor = formatAnchor(toAnchorSpec(anchorKind, anchorValue))
    }
  }
  const selectedCycleLabel = selectedAnchor ? cycleLabel(effectiveCycleDays(1, selectedAnchor), selectedAnchor) : 'Podaj poprawny offset'
  const selectedAnchorLabel = selectedAnchor ? anchorLabel(selectedAnchor) : ''
  let effectiveCycleForLead = 30
  if (anchorKind === 'cycle') {
    if (Number.isInteger(cycleDaysInput) && (cycleDaysInput ?? 0) > 0) effectiveCycleForLead = cycleDaysInput ?? 30
  } else if (selectedAnchor) {
    effectiveCycleForLead = effectiveCycleDays(30, selectedAnchor)
  }
  const defaultLead = defaultLeadDays(effectiveCycleForLead)

  const submitLabel = () => {
    if (isSubmitting) return 'Zapisywanie...'
    return subscription ? 'Zapisz zmiany' : 'Dodaj płatność'
  }

  const finish = async (input: SubscriptionInput, pastDuePolicy?: PastDuePolicy, effectiveOn?: string) => {
    setSubmitError(null)
    setSaving(true)
    try {
      await saveSubscription(input, subscription?.id, pastDuePolicy, effectiveOn)
      onClose()
    } catch (error) {
      setSubmitError(errorMessage(error))
    } finally {
      setSaving(false)
    }
  }

  const onSubmit = handleSubmit(async (values) => {
    setSubmitError(null)
    setPendingPastDue(null)
    const { anchorKind: kind, anchorValue, effective_on: effectiveOn, ...fields } = values
    const anchor = formatAnchor(toAnchorSpec(kind, anchorValue))
    const leadDays = fields.lead_days.trim()
    const input: SubscriptionInput = {
      ...fields,
      cycle_days: effectiveCycleDays(fields.cycle_days, anchor),
      lead_days: leadDays === '' ? -1 : Number(leadDays),
      name: fields.name.trim(),
      anchor,
      notes: fields.notes.trim(),
    }
    if (needsPastDueDecision(subscription, input)) {
      setPendingPastDue({ input, nextPayment: skipPastDue(input).next_payment, effectiveOn })
      return
    }
    await finish(input, undefined, effectiveOn)
  })

  return (
    <Modal title={subscription ? 'Edytuj płatność' : 'Nowa płatność'} onClose={onClose} closeDisabled={isSubmitting || saving}>
      <form onSubmit={onSubmit} className="space-y-4" noValidate>
        <div>
          <label htmlFor="sub-name" className={labelClass}>
            Nazwa
          </label>
          <input id="sub-name" className={inputClass} autoFocus {...register('name')} />
          {errors.name ? <p className={fieldErrorClass}>{errors.name.message}</p> : null}
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="sub-amount" className={labelClass}>
              Kwota
            </label>
            <input
              id="sub-amount"
              type="number"
              inputMode="decimal"
              step="0.01"
              min="0.01"
              className={inputClass}
              {...register('amount', { valueAsNumber: true })}
            />
            {errors.amount ? <p className={fieldErrorClass}>{errors.amount.message}</p> : null}
          </div>
          <div>
            <label htmlFor="sub-currency" className={labelClass}>
              Waluta
            </label>
            <select id="sub-currency" className={inputClass} {...register('currency')}>
              {currencyOptions.map((code) => (
                <option key={code} value={code}>
                  {code}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            {anchorKind === 'cycle' ? (
              <>
                <label htmlFor="sub-cycle" className={labelClass}>
                  Cykl (dni)
                </label>
                <input
                  id="sub-cycle"
                  type="number"
                  inputMode="numeric"
                  step="1"
                  min="1"
                  className={inputClass}
                  {...register('cycle_days', { valueAsNumber: true })}
                />
                {errors.cycle_days ? <p className={fieldErrorClass}>{errors.cycle_days.message}</p> : null}
              </>
            ) : (
              <>
                <p className={labelClass}>Cykl</p>
                <p className="pt-2 text-sm text-ink">{selectedCycleLabel}</p>
                <p className="mt-1 text-xs text-ink-2">Wynika z wybranej kotwicy.</p>
              </>
            )}
          </div>
          <div>
            <label htmlFor="sub-next" className={labelClass}>
              Następna płatność
            </label>
            <input id="sub-next" type="date" className={inputClass} {...register('next_payment')} />
            {errors.next_payment ? <p className={fieldErrorClass}>{errors.next_payment.message}</p> : null}
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="sub-anchor-kind" className={labelClass}>
              Kotwica daty
            </label>
            <select id="sub-anchor-kind" className={inputClass} {...register('anchorKind')}>
              <option value="cycle">Brak kotwicy (co N dni)</option>
              <option value="month">Pierwszy dzień miesiąca + offset</option>
              <option value="quarter">Pierwszy dzień kwartału + offset</option>
              <option value="year">Pierwszy dzień roku + offset</option>
            </select>
            {anchorKind !== 'cycle' && selectedAnchorLabel ? (
              <p className="mt-1 text-xs text-ink-2">{selectedAnchorLabel}</p>
            ) : null}
          </div>
          {anchorKind !== 'cycle' ? (
            <div>
              <label htmlFor="sub-anchor-value" className={labelClass}>
                Offset (dni)
              </label>
              <input
                id="sub-anchor-value"
                type="number"
                inputMode="numeric"
                step="1"
                min={OFFSET_LIMITS[anchorKind].min}
                max={OFFSET_LIMITS[anchorKind].max}
                className={inputClass}
                {...register('anchorValue', { valueAsNumber: true })}
              />
              <p className="mt-1 text-xs text-ink-2">
                0 = pierwszy dzień okresu, a -1 = ostatni dzień poprzedniego okresu.
              </p>
              {errors.anchorValue ? <p className={fieldErrorClass}>{errors.anchorValue.message}</p> : null}
            </div>
          ) : null}
        </div>

        <div>
          <label htmlFor="sub-end-date" className={labelClass}>
            Data zakończenia (opcjonalnie)
          </label>
          <input id="sub-end-date" type="date" className={inputClass} {...register('end_date')} />
          <p className="mt-1 text-xs text-ink-2">
            Termin równy dacie zakończenia jeszcze obowiązuje; następny po niej już nie.
          </p>
          {errors.end_date ? <p className={fieldErrorClass}>{errors.end_date.message}</p> : null}
        </div>

        <div>
          <label htmlFor="sub-effective-on" className={labelClass}>
            Obowiązuje od
          </label>
          <input id="sub-effective-on" type="date" className={inputClass} {...register('effective_on')} />
          <p className="mt-1 text-xs text-ink-2">
            Data na osi czasu historii zmian. Możesz wpisać datę wcześniejszą, jeśli poprawiasz historię.
          </p>
          {errors.effective_on ? <p className={fieldErrorClass}>{errors.effective_on.message}</p> : null}
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="sub-status" className={labelClass}>
              Status
            </label>
            <select id="sub-status" className={inputClass} {...register('status')}>
              {STATUSES.map((status) => (
                <option key={status} value={status}>
                  {STATUS_LABELS[status]}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="sub-type" className={labelClass}>
              Typ
            </label>
            <select id="sub-type" className={inputClass} {...register('type')}>
              {SUBSCRIPTION_TYPES.map((type) => (
                <option key={type} value={type}>
                  {TYPE_LABELS[type]}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div>
          <label htmlFor="sub-lead" className={labelClass}>
            Wyprzedzenie (dni)
          </label>
          <input
            id="sub-lead"
            type="number"
            inputMode="numeric"
            step="1"
            min="0"
            max="3660"
            placeholder={`Domyślnie ${defaultLead}`}
            className={inputClass}
            {...register('lead_days')}
          />
          <p className="mt-1 text-xs text-ink-2">
            Puste pole użyje wartości domyślnej zależnej od cyklu: 2 dni do 10 dni, 7 dni do 45 dni, 14 dni do 200 dni, 30 dni powyżej.
          </p>
          {errors.lead_days ? <p className={fieldErrorClass}>{errors.lead_days.message}</p> : null}
        </div>

        <label className="flex items-start gap-2 text-sm text-ink">
          <input
            type="checkbox"
            className="mt-0.5 h-4 w-4 rounded border-line-strong"
            {...register('estimated')}
          />
          <span>Kwota orientacyjna (zależy od zużycia lub stawki)</span>
        </label>

        <div>
          <label htmlFor="sub-notes" className={labelClass}>
            Uwagi
          </label>
          <textarea id="sub-notes" rows={3} className={inputClass} {...register('notes')} />
          {errors.notes ? <p className={fieldErrorClass}>{errors.notes.message}</p> : null}
        </div>

        {submitError ? (
          <p className="rounded-lg border border-danger-line bg-danger-soft px-3 py-2 text-sm text-danger">
            {submitError}
          </p>
        ) : null}

        {pendingPastDue ? (
          <div className="rounded-lg border border-warning-line bg-warning-soft p-3 text-sm text-ink">
            <p className="font-medium">
              Termin {formatDate(pendingPastDue.input.next_payment)} jest zaległy dla aktywnej płatności typu
              subskrypcja.
            </p>
            <p className="mt-1 text-ink-2">
              Bez wyboru cron wygenerowałby płatności za wszystkie terminy do dziś. Wybierz, co zrobić z zaległościami.
            </p>
            <div className="mt-3 flex flex-wrap justify-end gap-2">
              <button
                type="button"
                className={secondaryButtonClass}
                onClick={() => setPendingPastDue(null)}
                disabled={saving}
              >
                Anuluj
              </button>
              <button
                type="button"
                className={secondaryButtonClass}
                onClick={() => void finish(pendingPastDue.input, 'generate', pendingPastDue.effectiveOn)}
                disabled={saving}
              >
                Zostaw termin i wygeneruj zaległe
              </button>
              <button
                type="button"
                className={primaryButtonClass}
                onClick={() =>
                  void finish(
                    { ...pendingPastDue.input, next_payment: pendingPastDue.nextPayment },
                    'skip',
                    pendingPastDue.effectiveOn,
                  )
                }
                disabled={saving}
              >
                {pendingPastDue.nextPayment
                  ? `Przenieś na ${formatDate(pendingPastDue.nextPayment)} bez zaległych`
                  : 'Zakończ po ostatnim terminie bez zaległych'}
              </button>
            </div>
          </div>
        ) : (
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" className={secondaryButtonClass} onClick={onClose} disabled={isSubmitting || saving}>
              Anuluj
            </button>
            <button type="submit" className={primaryButtonClass} disabled={isSubmitting || saving}>
              {submitLabel()}
            </button>
          </div>
        )}
      </form>
    </Modal>
  )
}

export { SubscriptionFormModal }
