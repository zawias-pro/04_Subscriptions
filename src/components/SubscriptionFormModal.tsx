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
  effectiveCycleDays,
  formatAnchor,
  isDateAlignedWithAnchor,
  isValidIsoDate,
  parseAnchor,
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

const ANCHOR_KINDS = ['cycle', 'plusDays', 'dayOfMonth', 'quarterEnd'] as const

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
      .min(1, 'Minimum 1')
      .max(3660, 'Maksymalnie 3660'),
    next_payment: z
      .string()
      .refine((value) => value === '' || isValidIsoDate(value), 'Podaj poprawną datę'),
    status: z.enum(STATUSES),
    type: z.enum(SUBSCRIPTION_TYPES),
    lead_days: z.number({ error: 'Podaj liczbę dni' }).int('Podaj liczbę całkowitą').min(0, 'Minimum 0').max(3660, 'Maksymalnie 3660'),
    estimated: z.boolean(),
    notes: z.string().max(2000, 'Maksymalnie 2000 znaków'),
  })
  .superRefine((values, ctx) => {
    const dayValid = values.anchorKind !== 'dayOfMonth' || values.anchorValue <= 31
    if (!dayValid) {
      ctx.addIssue({ code: 'custom', path: ['anchorValue'], message: 'Dzień miesiąca musi być od 1 do 31.' })
      return
    }
    if (values.next_payment === '' || !Number.isInteger(values.anchorValue) || values.anchorValue < 1) return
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
  if (kind === 'plusDays') return { kind: 'plusDays', days: value }
  if (kind === 'dayOfMonth') return { kind: 'dayOfMonth', day: value }
  if (kind === 'quarterEnd') return { kind: 'quarterEnd' }
  return { kind: 'cycle' }
}

const anchorValueFromSpec = (spec: AnchorSpec): number => {
  if (spec.kind === 'plusDays') return spec.days
  if (spec.kind === 'dayOfMonth') return spec.day
  return 1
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
  const [pendingPastDue, setPendingPastDue] = useState<{ input: SubscriptionInput; nextPayment: string } | null>(
    null,
  )
  const currencyOptions = Array.from(
    new Set([
      ...PRESET_CURRENCIES,
      ...rates.map((rate) => rate.code),
      baseCurrency,
      subscription?.currency ?? baseCurrency,
    ]),
  )

  const initialAnchor: AnchorSpec = subscription ? parseAnchor(subscription.anchor) : { kind: 'cycle' }
  const initialAnchorValue = anchorValueFromSpec(initialAnchor)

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
          cycle_days: subscription.cycle_days,
          anchorKind: initialAnchor.kind,
          anchorValue: initialAnchorValue,
          next_payment: subscription.next_payment,
          status: subscription.status,
          type: subscription.type,
          lead_days: subscription.lead_days,
          estimated: subscription.estimated,
          notes: subscription.notes,
        }
      : {
          name: '',
          amount: 0,
          currency: baseCurrency,
          cycle_days: 30,
          anchorKind: initialAnchor.kind,
          anchorValue: initialAnchorValue,
          next_payment: '',
          status: 'active',
          type: 'subscription',
          lead_days: 7,
          estimated: false,
          notes: '',
        },
  })

  const anchorKind = useWatch({ control, name: 'anchorKind' })

  const submitLabel = () => {
    if (isSubmitting) return 'Zapisywanie...'
    return subscription ? 'Zapisz zmiany' : 'Dodaj płatność'
  }

  const finish = async (input: SubscriptionInput, pastDuePolicy?: PastDuePolicy) => {
    setSubmitError(null)
    setSaving(true)
    try {
      await saveSubscription(input, subscription?.id, pastDuePolicy)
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
    const { anchorKind: kind, anchorValue, ...fields } = values
    const anchor = formatAnchor(toAnchorSpec(kind, anchorValue))
    const input: SubscriptionInput = {
      ...fields,
      cycle_days: effectiveCycleDays(fields.cycle_days, anchor),
      name: fields.name.trim(),
      anchor,
      notes: fields.notes.trim(),
    }
    if (needsPastDueDecision(subscription, input)) {
      setPendingPastDue({ input, nextPayment: skipPastDue(input).next_payment })
      return
    }
    await finish(input)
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
            {anchorKind !== 'cycle' ? (
              <p className="mt-1 text-xs text-ink-2">Dla wybranej kotwicy efektywny cykl wynika z kotwicy.</p>
            ) : null}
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
              <option value="cycle">Data + cykl</option>
              <option value="plusDays">+ stała liczba dni</option>
              <option value="dayOfMonth">Dzień miesiąca</option>
              <option value="quarterEnd">Koniec kwartału</option>
            </select>
          </div>
          {anchorKind === 'plusDays' || anchorKind === 'dayOfMonth' ? (
            <div>
              <label htmlFor="sub-anchor-value" className={labelClass}>
                {anchorKind === 'plusDays' ? 'Liczba dni' : 'Dzień miesiąca (1-31)'}
              </label>
              <input
                id="sub-anchor-value"
                type="number"
                inputMode="numeric"
                step="1"
                min="1"
                max={anchorKind === 'plusDays' ? 3660 : 31}
                className={inputClass}
                {...register('anchorValue', { valueAsNumber: true })}
              />
              {errors.anchorValue ? <p className={fieldErrorClass}>{errors.anchorValue.message}</p> : null}
            </div>
          ) : null}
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
            className={inputClass}
            {...register('lead_days', { valueAsNumber: true })}
          />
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
                onClick={() => void finish(pendingPastDue.input, 'generate')}
                disabled={saving}
              >
                Zostaw termin i wygeneruj zaległe
              </button>
              <button
                type="button"
                className={primaryButtonClass}
                onClick={() =>
                  void finish({ ...pendingPastDue.input, next_payment: pendingPastDue.nextPayment }, 'skip')
                }
                disabled={saving}
              >
                Przenieś na {formatDate(pendingPastDue.nextPayment)} bez zaległych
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
