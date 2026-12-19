import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { useAppStore } from '../store/appStore.ts'
import { errorMessage } from '../lib/records.ts'
import { isValidIsoDate } from '../domain/schedule.ts'
import { DEFAULT_BASE_CURRENCY, PRESET_CURRENCIES, type Payment } from '../domain/types.ts'
import {
  cardClass,
  dangerButtonClass,
  fieldErrorClass,
  formatDate,
  inputClass,
  labelClass,
  primaryButtonClass,
  secondaryButtonClass,
} from './ui.ts'

const paymentEventSchema = z.object({
  name: z.string().trim().min(1, 'Nazwa jest wymagana').max(200, 'Maksymalnie 200 znaków'),
  amount: z.number({ error: 'Podaj kwotę' }).finite('Podaj kwotę').min(0.01, 'Kwota musi być co najmniej 0,01'),
  currency: z.string().regex(/^[A-Z]{3}$/, 'Wybierz walutę'),
  paid_on: z.string().refine((value) => isValidIsoDate(value), 'Podaj poprawną datę opłacenia'),
  scheduled_for: z.string().refine((value) => isValidIsoDate(value), 'Podaj poprawną datę terminu'),
  notes: z.string().max(2000, 'Maksymalnie 2000 znaków'),
})

type FormValues = z.infer<typeof paymentEventSchema>

type PaymentEventDetailProps = {
  payment: Payment
  onBack: () => void
  onSelectPayment: (id: string) => void
}

const PaymentEventDetail = ({ payment, onBack, onSelectPayment }: PaymentEventDetailProps) => {
  const subscriptions = useAppStore((state) => state.subscriptions)
  const rates = useAppStore((state) => state.rates)
  const baseCurrency = useAppStore((state) => state.authUser?.base_currency ?? DEFAULT_BASE_CURRENCY)
  const updatePayment = useAppStore((state) => state.updatePayment)
  const deletePayment = useAppStore((state) => state.deletePayment)
  const [submitError, setSubmitError] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [deleting, setDeleting] = useState(false)
  const linked = subscriptions.find((item) => item.id === payment.subscription)
  const currencyOptions = Array.from(
    new Set([
      ...PRESET_CURRENCIES,
      ...rates.map((rate) => rate.code),
      ...subscriptions.map((item) => item.currency),
      baseCurrency,
      payment.currency,
    ]),
  )
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({
    resolver: zodResolver(paymentEventSchema),
    defaultValues: {
      name: payment.name,
      amount: payment.amount,
      currency: payment.currency,
      paid_on: payment.paid_on,
      scheduled_for: payment.scheduled_for,
      notes: payment.notes,
    },
  })

  const onSubmit = handleSubmit(async (values) => {
    setSubmitError(null)
    setMessage(null)
    try {
      await updatePayment(payment.id, {
        name: values.name.trim(),
        amount: values.amount,
        currency: values.currency,
        paid_on: values.paid_on,
        scheduled_for: values.scheduled_for,
        notes: values.notes.trim(),
      })
      setMessage('Zapisano zmiany.')
    } catch (error) {
      setSubmitError(errorMessage(error))
    }
  })

  const remove = async () => {
    const confirmed = window.confirm(
      `Usunąć zdarzenie płatności „${payment.name}” z ${formatDate(payment.paid_on)}?`,
    )
    if (!confirmed) return
    setActionError(null)
    setDeleting(true)
    try {
      await deletePayment(payment.id)
      onBack()
    } catch (error) {
      setActionError(errorMessage(error))
      setDeleting(false)
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button type="button" className={secondaryButtonClass} onClick={onBack}>
          ← Wróć
        </button>
        <div className="text-right">
          <h2 className="text-lg font-bold text-ink">Zdarzenie płatności</h2>
          <p className="text-xs text-ink-2">{formatDate(payment.paid_on)}</p>
        </div>
      </div>

      {actionError ? (
        <p className="rounded-xl border border-danger-line bg-danger-soft px-4 py-3 text-sm text-danger">
          {actionError}
        </p>
      ) : null}

      <section className={cardClass}>
        <div className="mb-4 border-b border-line pb-3">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-ink-2">Płatność</p>
          {linked ? (
            <button
              type="button"
              onClick={() => onSelectPayment(linked.id)}
              title="Pokaż płatność"
              className="mt-0.5 text-left font-medium text-accent hover:underline"
            >
              {linked.name}
            </button>
          ) : (
            <span className="mt-0.5 block font-medium text-ink">brak powiązania</span>
          )}
        </div>

        <form onSubmit={onSubmit} className="space-y-4" noValidate>
          <div>
            <label htmlFor="event-name" className={labelClass}>
              Nazwa
            </label>
            <input id="event-name" className={inputClass} {...register('name')} />
            {errors.name ? <p className={fieldErrorClass}>{errors.name.message}</p> : null}
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="event-amount" className={labelClass}>
                Kwota
              </label>
              <input
                id="event-amount"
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
              <label htmlFor="event-currency" className={labelClass}>
                Waluta
              </label>
              <select id="event-currency" className={inputClass} {...register('currency')}>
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
              <label htmlFor="event-paid-on" className={labelClass}>
                Opłacono
              </label>
              <input id="event-paid-on" type="date" className={inputClass} {...register('paid_on')} />
              {errors.paid_on ? <p className={fieldErrorClass}>{errors.paid_on.message}</p> : null}
            </div>
            <div>
              <label htmlFor="event-scheduled" className={labelClass}>
                Termin
              </label>
              <input id="event-scheduled" type="date" className={inputClass} {...register('scheduled_for')} />
              {errors.scheduled_for ? <p className={fieldErrorClass}>{errors.scheduled_for.message}</p> : null}
            </div>
          </div>

          <div>
            <label htmlFor="event-notes" className={labelClass}>
              Komentarz (opcjonalnie)
            </label>
            <textarea
              id="event-notes"
              rows={3}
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
          {message ? (
            <p className="rounded-lg border border-success-line bg-success-soft px-3 py-2 text-sm text-success">
              {message}
            </p>
          ) : null}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
            <button
              type="button"
              className={dangerButtonClass}
              onClick={() => void remove()}
              disabled={isSubmitting || deleting}
            >
              {deleting ? '...' : 'Usuń zdarzenie płatności'}
            </button>
            <div className="flex gap-2">
              <button type="button" className={secondaryButtonClass} onClick={onBack} disabled={isSubmitting || deleting}>
                Anuluj
              </button>
              <button type="submit" className={primaryButtonClass} disabled={isSubmitting || deleting}>
                {isSubmitting ? 'Zapisywanie...' : 'Zapisz zmiany'}
              </button>
            </div>
          </div>
        </form>
      </section>
    </div>
  )
}

export { PaymentEventDetail }
