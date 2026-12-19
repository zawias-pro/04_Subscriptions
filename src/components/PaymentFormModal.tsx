import { useState } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { Modal } from './Modal.tsx'
import { fieldErrorClass, inputClass, labelClass, primaryButtonClass, secondaryButtonClass } from './ui.ts'
import { useAppStore } from '../store/appStore.ts'
import { errorMessage } from '../lib/records.ts'
import { isValidIsoDate, todayIsoDate } from '../domain/schedule.ts'
import {
  DEFAULT_BASE_CURRENCY,
  PRESET_CURRENCIES,
  TYPE_LABELS,
  isManualPaymentType,
} from '../domain/types.ts'

const paymentEventFormSchema = z.object({
  subscription: z.string(),
  name: z.string().trim().min(1, 'Nazwa jest wymagana').max(200, 'Maksymalnie 200 znaków'),
  amount: z.number({ error: 'Podaj kwotę' }).finite('Podaj kwotę').min(0.01, 'Kwota musi być co najmniej 0,01'),
  currency: z.string().regex(/^[A-Z]{3}$/, 'Wybierz walutę'),
  paid_on: z.string().refine((value) => isValidIsoDate(value), 'Podaj poprawną datę opłacenia'),
  scheduled_for: z.string().refine((value) => isValidIsoDate(value), 'Podaj poprawną datę terminu'),
  notes: z.string().max(2000, 'Maksymalnie 2000 znaków'),
})

type FormValues = z.infer<typeof paymentEventFormSchema>

type PaymentFormModalProps = {
  onClose: () => void
}

const PaymentFormModal = ({ onClose }: PaymentFormModalProps) => {
  const subscriptions = useAppStore((state) => state.subscriptions)
  const rates = useAppStore((state) => state.rates)
  const baseCurrency = useAppStore((state) => state.authUser?.base_currency ?? DEFAULT_BASE_CURRENCY)
  const addPayment = useAppStore((state) => state.addPayment)
  const [submitError, setSubmitError] = useState<string | null>(null)
  const manual = subscriptions.filter((item) => isManualPaymentType(item.type))
  const first = manual[0]
  const currencyOptions = Array.from(
    new Set([
      ...PRESET_CURRENCIES,
      ...rates.map((rate) => rate.code),
      ...subscriptions.map((item) => item.currency),
      baseCurrency,
    ]),
  )

  const {
    register,
    control,
    handleSubmit,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({
    resolver: zodResolver(paymentEventFormSchema),
    defaultValues: {
      subscription: first?.id ?? '',
      name: first?.name ?? '',
      amount: first?.amount ?? 0,
      currency: first?.currency ?? baseCurrency,
      paid_on: todayIsoDate(),
      scheduled_for: first?.next_payment ?? '',
      notes: '',
    },
  })

  const selectedId = useWatch({ control, name: 'subscription' })

  const selectSubscription = (id: string) => {
    const item = manual.find((entry) => entry.id === id)
    if (!item) return
    setValue('subscription', item.id)
    setValue('name', item.name)
    setValue('amount', item.amount)
    setValue('currency', item.currency)
    setValue('scheduled_for', item.next_payment)
  }

  const onSubmit = handleSubmit(async (values) => {
    setSubmitError(null)
    if (!values.subscription) {
      setSubmitError('Wybierz płatność.')
      return
    }
    try {
      await addPayment({
        name: values.name.trim(),
        amount: values.amount,
        currency: values.currency,
        paid_on: values.paid_on,
        scheduled_for: values.scheduled_for,
        subscription: values.subscription,
        notes: values.notes.trim(),
      })
      onClose()
    } catch (error) {
      setSubmitError(errorMessage(error))
    }
  })

  if (manual.length === 0) {
    return (
      <Modal title="Dodaj zdarzenie płatności" onClose={onClose}>
        <p className="text-sm text-ink-2">
          Brak faktur i opłat rocznych. Dodaj taką płatność w zakładce Płatności, żeby zapisać ręczne zdarzenie
          płatności. Zdarzenia płatności subskrypcji zapisuje automatycznie cron.
        </p>
        <div className="mt-4 flex justify-end">
          <button type="button" className={secondaryButtonClass} onClick={onClose}>
            Zamknij
          </button>
        </div>
      </Modal>
    )
  }

  return (
    <Modal title="Dodaj zdarzenie płatności" onClose={onClose} closeDisabled={isSubmitting}>
      <form onSubmit={onSubmit} className="space-y-4" noValidate>
        <div>
          <label htmlFor="pay-subscription" className={labelClass}>
            Płatność
          </label>
          <select
            id="pay-subscription"
            className={inputClass}
            value={selectedId}
            onChange={(event) => selectSubscription(event.target.value)}
          >
            {manual.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name} ({TYPE_LABELS[item.type]})
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="pay-name" className={labelClass}>
            Nazwa
          </label>
          <input id="pay-name" className={inputClass} autoFocus {...register('name')} />
          {errors.name ? <p className={fieldErrorClass}>{errors.name.message}</p> : null}
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="pay-amount" className={labelClass}>
              Kwota
            </label>
            <input
              id="pay-amount"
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
            <label htmlFor="pay-currency" className={labelClass}>
              Waluta
            </label>
            <select id="pay-currency" className={inputClass} {...register('currency')}>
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
            <label htmlFor="pay-paid-on" className={labelClass}>
              Opłacono
            </label>
            <input id="pay-paid-on" type="date" className={inputClass} {...register('paid_on')} />
            {errors.paid_on ? <p className={fieldErrorClass}>{errors.paid_on.message}</p> : null}
          </div>
          <div>
            <label htmlFor="pay-scheduled" className={labelClass}>
              Termin
            </label>
            <input id="pay-scheduled" type="date" className={inputClass} {...register('scheduled_for')} />
            {errors.scheduled_for ? <p className={fieldErrorClass}>{errors.scheduled_for.message}</p> : null}
          </div>
        </div>

        <div>
          <label htmlFor="pay-notes" className={labelClass}>
            Komentarz (opcjonalnie)
          </label>
          <textarea
            id="pay-notes"
            rows={2}
            className={inputClass}
            placeholder="Np. jednorazowy rabat, promocja pierwszego miesiąca"
            {...register('notes')}
          />
          {errors.notes ? <p className={fieldErrorClass}>{errors.notes.message}</p> : null}
        </div>

        {submitError ? (
          <p className="rounded-lg border border-danger-line bg-danger-soft px-3 py-2 text-sm text-danger">
            {submitError}
          </p>
        ) : null}

        <div className="flex justify-end gap-2 pt-2">
          <button type="button" className={secondaryButtonClass} onClick={onClose} disabled={isSubmitting}>
            Anuluj
          </button>
          <button type="submit" className={primaryButtonClass} disabled={isSubmitting}>
            {isSubmitting ? 'Zapisywanie...' : 'Dodaj zdarzenie płatności'}
          </button>
        </div>
      </form>
    </Modal>
  )
}

export { PaymentFormModal }
