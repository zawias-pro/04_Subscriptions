import { useState } from 'react'
import { useAppStore } from '../store/appStore.ts'
import { errorMessage } from '../lib/records.ts'
import { roundRate, rebaseRates } from '../domain/money.ts'
import {
  DEFAULT_BASE_CURRENCY,
  PRESET_CURRENCIES,
  isCurrencyCode,
  normalizeCurrencyCode,
  type Currency,
  type CurrencyRate,
} from '../domain/types.ts'
import { cardClass, fieldErrorClass, inputClass, labelClass, primaryButtonClass, secondaryButtonClass } from './ui.ts'

type RateRow = {
  code: Currency
  value: string
}

type RatesForm = {
  baseCurrency: Currency
  rows: RateRow[]
}

const formatRate = (value: number): string => (value > 0 ? roundRate(value).toFixed(4) : '')

const parseRate = (text: string): number | null => {
  const normalized = text.trim().replace(',', '.')
  if (normalized === '') return null
  const value = Number(normalized)
  if (!Number.isFinite(value) || value <= 0) throw new Error('Kurs musi być liczbą większą od 0.')
  const rounded = roundRate(value)
  if (rounded <= 0) throw new Error('Kurs po zaokrągleniu do 4 miejsc musi być większy od 0.')
  return rounded
}

const buildForm = (baseCurrency: Currency, rates: CurrencyRate[]): RatesForm => {
  const codes = Array.from(new Set<Currency>([...PRESET_CURRENCIES, ...rates.map((rate) => rate.code), baseCurrency])).filter(
    (code) => code !== baseCurrency,
  )
  return {
    baseCurrency,
    rows: codes.map((code) => ({
      code,
      value: formatRate(rates.find((rate) => rate.code === code)?.rate_to_base ?? 0),
    })),
  }
}

const RatesPanel = () => {
  const storedBase = useAppStore((state) => state.authUser?.base_currency ?? DEFAULT_BASE_CURRENCY)
  const storedRates = useAppStore((state) => state.rates)
  const saveSettings = useAppStore((state) => state.saveSettings)
  const [form, setForm] = useState<RatesForm>(() => buildForm(storedBase, storedRates))
  const [newCode, setNewCode] = useState('')
  const [newRate, setNewRate] = useState('')
  const [message, setMessage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [isSaving, setIsSaving] = useState(false)

  const baseOptions = Array.from(
    new Set<Currency>([...PRESET_CURRENCIES, ...form.rows.map((row) => row.code), form.baseCurrency]),
  )

  const updateRow = (code: Currency, value: string) => {
    setMessage(null)
    setError(null)
    setForm((current) => ({
      ...current,
      rows: current.rows.map((row) => (row.code === code ? { ...row, value } : row)),
    }))
  }

  const changeBase = (nextBase: Currency) => {
    setMessage(null)
    setError(null)
    if (nextBase === form.baseCurrency) return
    try {
      const entered: CurrencyRate[] = []
      for (const row of form.rows) {
        const parsed = parseRate(row.value)
        if (parsed !== null) entered.push({ id: '', user: '', code: row.code, rate_to_base: parsed })
      }
      const rebased = rebaseRates(entered, form.baseCurrency, nextBase)
      if (rebased === null) {
        setError(`Najpierw wpisz kurs dla ${nextBase}, żeby przeliczyć pozostałe kursy.`)
        return
      }
      const rebasedMap = new Map(rebased.map((item) => [item.code, item.rate_to_base]))
      const codes = Array.from(
        new Set<Currency>([
          ...PRESET_CURRENCIES,
          ...form.rows.map((row) => row.code),
          form.baseCurrency,
          nextBase,
          ...rebased.map((item) => item.code),
        ]),
      ).filter((code) => code !== nextBase)
      setForm({
        baseCurrency: nextBase,
        rows: codes.map((code) => {
          const rate = rebasedMap.get(code)
          if (rate !== undefined) return { code, value: formatRate(rate) }
          const existing = form.rows.find((row) => row.code === code)
          return existing ? existing : { code, value: '' }
        }),
      })
    } catch (parseError) {
      setError(errorMessage(parseError))
    }
  }

  const addCurrency = () => {
    setMessage(null)
    setError(null)
    const code = normalizeCurrencyCode(newCode)
    if (!isCurrencyCode(code)) {
      setError('Kod waluty to 3 wielkie litery, na przykład CZK.')
      return
    }
    if (code === form.baseCurrency || form.rows.some((row) => row.code === code)) {
      setError('Ta waluta już jest na liście.')
      return
    }
    try {
      const rate = parseRate(newRate)
      if (rate === null) {
        setError('Podaj kurs nowej waluty.')
        return
      }
      setForm((current) => ({ ...current, rows: [...current.rows, { code, value: formatRate(rate) }] }))
      setNewCode('')
      setNewRate('')
    } catch (parseError) {
      setError(errorMessage(parseError))
    }
  }

  const save = async () => {
    setMessage(null)
    setError(null)
    let desired: Array<{ code: Currency; rate_to_base: number }>
    try {
      desired = []
      for (const row of form.rows) {
        const parsed = parseRate(row.value)
        if (parsed !== null) desired.push({ code: row.code, rate_to_base: parsed })
      }
    } catch (parseError) {
      setError(errorMessage(parseError))
      return
    }
    setIsSaving(true)
    try {
      await saveSettings(form.baseCurrency, desired)
      setForm(buildForm(form.baseCurrency, desired.map((item) => ({ id: '', user: '', code: item.code, rate_to_base: item.rate_to_base }))))
      setMessage('Zapisano.')
    } catch (saveError) {
      setError(errorMessage(saveError))
    } finally {
      setIsSaving(false)
    }
  }

  return (
    <section className={`${cardClass} max-w-3xl`}>
      <h2 className="text-base font-semibold text-ink">Kursy walut</h2>
      <p className="mt-1 text-sm text-ink-2">
        Jeden zapis dla całego formularza. Zmiana waluty bazowej przelicza wpisane kursy. Precyzja: 4 miejsca po
        przecinku. Puste pole usuwa kurs tylko wtedy, gdy żadna płatność nie używa tej waluty.
      </p>

      <div className="mt-4 max-w-xs">
        <label htmlFor="base-currency" className={labelClass}>
          Waluta bazowa
        </label>
        <select
          id="base-currency"
          className={inputClass}
          value={form.baseCurrency}
          onChange={(event) => changeBase(event.target.value)}
        >
          {baseOptions.map((code) => (
            <option key={code} value={code}>
              {code}
            </option>
          ))}
        </select>
      </div>

      <div className="mt-4 divide-y divide-line rounded-xl border border-line">
        {form.rows.map((row) => (
          <div key={row.code} className="grid grid-cols-[minmax(110px,1fr)_150px] items-center gap-3 px-3 py-2">
            <label htmlFor={`rate-${row.code}`} className="text-sm font-medium text-ink">
              1 {row.code} = ? {form.baseCurrency}
            </label>
            <input
              id={`rate-${row.code}`}
              type="number"
              inputMode="decimal"
              step="0.0001"
              min="0.0001"
              placeholder="0.0000"
              className={`${inputClass} text-right tabular-nums`}
              value={row.value}
              onChange={(event) => updateRow(row.code, event.target.value)}
            />
          </div>
        ))}
      </div>

      <div className="mt-5 border-t border-line pt-4">
        <h3 className="text-sm font-semibold text-ink">Dodaj walutę</h3>
        <div className="mt-2 grid max-w-md grid-cols-[100px_minmax(0,1fr)_auto] items-end gap-2">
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
                setError(null)
              }}
            />
          </div>
          <div>
            <label htmlFor="new-currency-rate" className={labelClass}>
              Kurs do {form.baseCurrency}
            </label>
            <input
              id="new-currency-rate"
              type="number"
              inputMode="decimal"
              step="0.0001"
              min="0.0001"
              placeholder="0.0000"
              className={`${inputClass} text-right tabular-nums`}
              value={newRate}
              onChange={(event) => {
                setNewRate(event.target.value)
                setError(null)
              }}
            />
          </div>
          <button type="button" className={secondaryButtonClass} onClick={addCurrency}>
            Dodaj
          </button>
        </div>
      </div>

      {error ? <p className={fieldErrorClass}>{error}</p> : null}
      {message ? <p className="mt-2 text-sm text-success">{message}</p> : null}

      <div className="mt-4 flex justify-end">
        <button type="button" className={primaryButtonClass} onClick={() => void save()} disabled={isSaving}>
          {isSaving ? 'Zapisywanie...' : 'Zapisz zmiany'}
        </button>
      </div>
    </section>
  )
}

export { RatesPanel }
