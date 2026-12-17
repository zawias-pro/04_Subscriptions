import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { useAppStore } from '../store/appStore.ts'
import { errorMessage } from '../lib/records.ts'
import { fieldErrorClass, inputClass, labelClass, primaryButtonClass } from '../components/ui.ts'
import { ThemeToggle } from '../components/ThemeToggle.tsx'

const loginSchema = z.object({
  email: z
    .string()
    .trim()
    .min(1, 'Podaj adres email')
    .regex(/^[^@\s]+@[^@\s]+\.[^@\s]+$/, 'Podaj poprawny adres email'),
  password: z.string().min(1, 'Podaj hasło'),
})

type LoginValues = z.infer<typeof loginSchema>

const AuthForm = () => {
  const login = useAppStore((state) => state.login)
  const storeError = useAppStore((state) => state.error)
  const [submitError, setSubmitError] = useState<string | null>(null)
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: '', password: '' },
  })

  const onSubmit = handleSubmit(async (values) => {
    setSubmitError(null)
    try {
      await login(values.email, values.password)
    } catch (error) {
      setSubmitError(errorMessage(error))
    }
  })

  return (
    <div className="relative flex min-h-dvh items-center justify-center bg-app px-4 py-10">
      <div className="absolute right-4 top-4">
        <ThemeToggle />
      </div>
      <div className="w-full max-w-sm rounded-2xl border border-line bg-surface p-6 shadow-sm">
        <div className="mb-6">
          <p className="text-xs font-semibold uppercase tracking-widest text-accent">
            04_Subscriptions
          </p>
          <h1 className="mt-1 text-2xl font-bold text-ink">Zaloguj się</h1>
          <p className="mt-1 text-sm text-ink-2">Płatności, zdarzenia płatności i nadchodzące terminy.</p>
        </div>
        <form onSubmit={onSubmit} className="space-y-4" noValidate>
          <div>
            <label htmlFor="email" className={labelClass}>
              Email
            </label>
            <input id="email" type="email" autoComplete="email" className={inputClass} {...register('email')} />
            {errors.email ? <p className={fieldErrorClass}>{errors.email.message}</p> : null}
          </div>
          <div>
            <label htmlFor="password" className={labelClass}>
              Hasło
            </label>
            <input
              id="password"
              type="password"
              autoComplete="current-password"
              className={inputClass}
              {...register('password')}
            />
            {errors.password ? <p className={fieldErrorClass}>{errors.password.message}</p> : null}
          </div>
          {submitError || storeError ? (
            <p className="rounded-lg border border-danger-line bg-danger-soft px-3 py-2 text-sm text-danger">
              {submitError ?? storeError}
            </p>
          ) : null}
          <button type="submit" className={`${primaryButtonClass} w-full`} disabled={isSubmitting}>
            {isSubmitting ? 'Logowanie...' : 'Zaloguj się'}
          </button>
        </form>
      </div>
    </div>
  )
}

export { AuthForm }
