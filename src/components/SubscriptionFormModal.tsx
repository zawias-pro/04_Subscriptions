import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { Modal } from './Modal.tsx'
import { fieldErrorClass, inputClass, labelClass, primaryButtonClass, secondaryButtonClass } from './ui.ts'
import { useAppStore } from '../store/appStore.ts'
import { errorMessage } from '../lib/records.ts'
import { isValidAnchor } from '../domain/schedule.ts'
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

const subscriptionFormSchema = z.object({
  name: z.string().trim().min(1, 'Nazwa jest wymagana').max(200, 'Maksymalnie 200 znaków'),
  amount: z.number({ error: 'Podaj kwotę' }).finite('Podaj kwotę').positive('Kwota musi być większa od 0'),
  currency: z.string().regex(/^[A-Z]{3}$/, 'Wybierz walutę'),
  cycle_days: z
    .number({ error: 'Podaj cykl' })
    .int('Cykl musi być liczbą całkowitą')
    .min(1, 'Cykl musi być większy od 0'),
  anchor: z
    .string()
    .trim()
    .refine(isValidAnchor, 'Puste, +30 dni, dzień 5 albo koniec kwartału'),
  next_payment: z
    .string()
    .refine((value) => value === '' || /^\d{4}-\d{2}-\d{2}$/.test(value), 'Podaj poprawną datę'),
  status: z.enum(STATUSES),
  type: z.enum(SUBSCRIPTION_TYPES),
  lead_days: z.number({ error: 'Podaj liczbę dni' }).int('Podaj liczbę całkowitą').min(0, 'Minimum 0'),
  estimated: z.boolean(),
  notes: z.string().max(2000, 'Maksymalnie 2000 znaków'),
})

type FormValues = z.infer<typeof subscriptionFormSchema>

type SubscriptionFormModalProps = {
  subscription: Subscription | null
  onClose: () => void
}

const SubscriptionFormModal = ({ subscription, onClose }: SubscriptionFormModalProps) => {
  const saveSubscription = useAppStore((state) => state.saveSubscription)
  const baseCurrency = useAppStore((state) => state.authUser?.base_currency ?? DEFAULT_BASE_CURRENCY)
  const rates = useAppStore((state) => state.rates)
  const [submitError, setSubmitError] = useState<string | null>(null)
  const currencyOptions = Array.from(
    new Set([
      ...PRESET_CURRENCIES,
      ...rates.map((rate) => rate.code),
      baseCurrency,
      subscription?.currency ?? baseCurrency,
    ]),
  )

  const {
    register,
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
          anchor: subscription.anchor,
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
          anchor: '',
          next_payment: '',
          status: 'active',
          type: 'subscription',
          lead_days: 7,
          estimated: false,
          notes: '',
        },
  })

  const submitLabel = () => {
    if (isSubmitting) return 'Zapisywanie...'
    return subscription ? 'Zapisz zmiany' : 'Dodaj pozycję'
  }

  const onSubmit = handleSubmit(async (values) => {
    setSubmitError(null)
    const input: SubscriptionInput = {
      ...values,
      name: values.name.trim(),
      anchor: values.anchor.trim(),
      notes: values.notes.trim(),
    }
    try {
      await saveSubscription(input, subscription?.id)
      onClose()
    } catch (error) {
      setSubmitError(errorMessage(error))
    }
  })

  return (
    <Modal title={subscription ? 'Edytuj pozycję' : 'Nowa pozycja'} onClose={onClose}>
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
          </div>
          <div>
            <label htmlFor="sub-next" className={labelClass}>
              Następna płatność
            </label>
            <input id="sub-next" type="date" className={inputClass} {...register('next_payment')} />
            {errors.next_payment ? <p className={fieldErrorClass}>{errors.next_payment.message}</p> : null}
          </div>
        </div>

        <div>
          <label htmlFor="sub-anchor" className={labelClass}>
            Kotwica daty
          </label>
          <input
            id="sub-anchor"
            className={inputClass}
            placeholder="puste = data + cykl, +30 dni, dzień 5, koniec kwartału"
            {...register('anchor')}
          />
          {errors.anchor ? <p className={fieldErrorClass}>{errors.anchor.message}</p> : null}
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

        <label className="flex items-start gap-2 text-sm text-slate-700 dark:text-slate-200">
          <input
            type="checkbox"
            className="mt-0.5 h-4 w-4 rounded border-slate-300 dark:border-slate-600 dark:bg-slate-950"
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
          <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300">
            {submitError}
          </p>
        ) : null}

        <div className="flex justify-end gap-2 pt-2">
          <button type="button" className={secondaryButtonClass} onClick={onClose}>
            Anuluj
          </button>
          <button type="submit" className={primaryButtonClass} disabled={isSubmitting}>
            {submitLabel()}
          </button>
        </div>
      </form>
    </Modal>
  )
}

export { SubscriptionFormModal }
