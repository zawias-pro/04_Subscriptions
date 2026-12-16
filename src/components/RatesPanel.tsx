import { useState } from 'react'
import { useAppStore } from '../store/appStore.ts'
import { errorMessage } from '../lib/records.ts'
import { CURRENCIES, DEFAULT_BASE_CURRENCY, type Currency } from '../domain/types.ts'
import { cardClass, inputClass, smallButtonClass } from './ui.ts'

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
      <label htmlFor={`rate-${code}`} className="text-sm font-medium text-slate-700">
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
      {message ? <p className="text-xs text-emerald-700">{message}</p> : null}
      {error ? <p className="text-xs text-red-600">{error}</p> : null}
    </div>
  )
}

const RatesPanel = () => {
  const baseCurrency = useAppStore((state) => state.authUser?.base_currency ?? DEFAULT_BASE_CURRENCY)
  const rates = useAppStore((state) => state.rates)
  const others = CURRENCIES.filter((code) => code !== baseCurrency)

  return (
    <section className={cardClass}>
      <h2 className="text-base font-semibold text-slate-900">Kursy walut</h2>
      <p className="mt-1 text-sm text-slate-500">
        Waluta bazowa: <strong className="font-semibold text-slate-700">{baseCurrency}</strong>. Kursy wpisujesz
        ręcznie; zmiana waluty bazowej czyści zapisane kursy.
      </p>
      <div className="mt-4 space-y-4">
        {others.map((code) => (
          <RateRow
            key={`${baseCurrency}-${code}`}
            code={code}
            baseCurrency={baseCurrency}
            initialRate={rates.find((rate) => rate.code === code)?.rate_to_base ?? 0}
          />
        ))}
      </div>
    </section>
  )
}

export { RatesPanel }
