import { useState } from 'react'
import { useAppStore } from '../store/appStore.ts'
import { errorMessage } from '../lib/records.ts'
import {
  DEFAULT_BASE_CURRENCY,
  PRESET_CURRENCIES,
  isCurrencyCode,
  normalizeCurrencyCode,
  type Currency,
} from '../domain/types.ts'
import { fieldErrorClass, inputClass, labelClass, primaryButtonClass, smallButtonClass } from './ui.ts'

type RateRowProps = {
  code: Currency
  baseCurrency: Currency
  initialRate: number
}

const RateRow = ({ code, baseCurrency, initialRate }: RateRowProps) => {
  const saveRate = useAppStore((state) => state.saveRate)
  const [value, setValue] = useState(initialRate > 0 ? String(initialRate) : '')
  const [isSaving, setIsSaving] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const save = async () => {
    setMessage(null)
    setError(null)
    const rate = Number(value.replace(',', '.'))
    if (!Number.isFinite(rate) || rate <= 0) {
      setError('Kurs musi być liczbą większą od 0.')
      return
    }
    setIsSaving(true)
    try {
      await saveRate(code, rate)
      setValue(String(rate))
      setMessage('Zapisano.')
    } catch (saveError) {
      setError(errorMessage(saveError))
    } finally {
      setIsSaving(false)
    }
  }

  return (
    <div className="space-y-1.5">
      <label htmlFor={`rate-${code}`} className="text-sm font-medium text-slate-700 dark:text-slate-200">
        1 {code} = ? {baseCurrency}
      </label>
      <div className="flex gap-2">
        <input
          id={`rate-${code}`}
          type="number"
          inputMode="decimal"
          step="any"
          min="0.000001"
          placeholder="np. 4.25"
          className={inputClass}
          value={value}
          onChange={(event) => {
            setValue(event.target.value)
            setMessage(null)
            setError(null)
          }}
        />
        <button type="button" className={smallButtonClass} onClick={() => void save()} disabled={isSaving}>
          {isSaving ? '...' : 'Zapisz'}
        </button>
      </div>
      {message ? <p className="text-xs text-emerald-700 dark:text-emerald-400">{message}</p> : null}
      {error ? <p className="text-xs text-red-600 dark:text-red-400">{error}</p> : null}
    </div>
  )
}

const RatesPanel = () => {
  const baseCurrency = useAppStore((state) => state.authUser?.base_currency ?? DEFAULT_BASE_CURRENCY)
  const rates = useAppStore((state) => state.rates)
  const saveRate = useAppStore((state) => state.saveRate)
  const [newCode, setNewCode] = useState('')
  const [newRate, setNewRate] = useState('')
  const [addError, setAddError] = useState<string | null>(null)
  const [isAdding, setIsAdding] = useState(false)

  const rowCodes = Array.from(new Set<Currency>([...PRESET_CURRENCIES, ...rates.map((rate) => rate.code)])).filter(
    (code) => code !== baseCurrency,
  )
  const knownCodes = new Set<Currency>([baseCurrency, ...rowCodes])

  const addCurrency = async () => {
    setAddError(null)
    const code = normalizeCurrencyCode(newCode)
    if (!isCurrencyCode(code)) {
      setAddError('Kod waluty to 3 wielkie litery, np. CZK.')
      return
    }
    if (knownCodes.has(code)) {
      setAddError('Ta waluta już jest na liście.')
      return
    }
    const rate = Number(newRate.replace(',', '.'))
    if (!Number.isFinite(rate) || rate <= 0) {
      setAddError('Kurs musi być liczbą większą od 0.')
      return
    }
    setIsAdding(true)
    try {
      await saveRate(code, rate)
      setNewCode('')
      setNewRate('')
    } catch (saveError) {
      setAddError(errorMessage(saveError))
    } finally {
      setIsAdding(false)
    }
  }

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5 dark:border-slate-800 dark:bg-slate-900">
      <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">Kursy walut</h2>
      <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
        Waluta bazowa: <strong className="font-semibold text-slate-700 dark:text-slate-200">{baseCurrency}</strong>.
        Kursy wpisujesz ręcznie; zmiana waluty bazowej przelicza zapisane kursy. Możesz dodać własną walutę, np. CZK.
      </p>
      <div className="mt-4 space-y-4">
        {rowCodes.map((code) => (
          <RateRow
            key={`${baseCurrency}-${code}`}
            code={code}
            baseCurrency={baseCurrency}
            initialRate={rates.find((rate) => rate.code === code)?.rate_to_base ?? 0}
          />
        ))}
      </div>

      <div className="mt-5 border-t border-slate-100 pt-4 dark:border-slate-800">
        <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Dodaj walutę</h3>
        <div className="mt-2 grid grid-cols-[90px_minmax(0,1fr)] gap-2">
          <div>
            <label htmlFor="new-currency-code" className={labelClass}>
              Kod
            </label>
            <input
              id="new-currency-code"
              className={`${inputClass} uppercase`}
              maxLength={3}
              placeholder="CZK"
              value={newCode}
              onChange={(event) => {
                setNewCode(normalizeCurrencyCode(event.target.value).slice(0, 3))
                setAddError(null)
              }}
            />
          </div>
          <div>
            <label htmlFor="new-currency-rate" className={labelClass}>
              1 kod = ? {baseCurrency}
            </label>
            <input
              id="new-currency-rate"
              type="number"
              inputMode="decimal"
              step="any"
              min="0.000001"
              placeholder="np. 0.041"
              className={inputClass}
              value={newRate}
              onChange={(event) => {
                setNewRate(event.target.value)
                setAddError(null)
              }}
            />
          </div>
        </div>
        {addError ? <p className={fieldErrorClass}>{addError}</p> : null}
        <button
          type="button"
          className={`${primaryButtonClass} mt-3 w-full`}
          onClick={() => void addCurrency()}
          disabled={isAdding}
        >
          {isAdding ? 'Dodawanie...' : 'Dodaj walutę'}
        </button>
      </div>
    </section>
  )
}

export { RatesPanel }
