import { useState } from 'react'
import { todayLocal } from '../lib/date.js'
import type { Overview } from '../lib/types.js'
import { useHideValues, useMoney } from '../ui/hideValues.js'

export function WeekChart({ month, weeks }: { month: string; weeks: Overview['weeks'] }) {
  const money = useMoney()
  const { hidden } = useHideValues()
  // Começa na semana de hoje; em outro mês, na primeira.
  const today = todayLocal()
  const day = today.startsWith(month) ? Number(today.slice(8)) : 1
  const [selected, setSelected] = useState(() => weeks.findIndex((w) => day <= w.endDay))
  const max = Math.max(...weeks.map((w) => w.totalCents), 1)
  const week = weeks[selected]

  return (
    <section className="card" aria-label="Gastos por semana">
      <div className="row">
        <h2>Gastos por semana</h2>
        <strong role="status">{week && money(week.totalCents)}</strong>
      </div>
      <div className="chart">
        {weeks.map((w, index) => (
          <button
            key={w.startDay}
            type="button"
            aria-pressed={index === selected}
            onClick={() => setSelected(index)}
          >
            {/* Com os valores ocultos, a altura também não pode revelar nada. */}
            <span style={{ height: hidden ? 40 : Math.max(6, (w.totalCents * 80) / max) }} />
            {w.startDay} a {w.endDay}
          </button>
        ))}
      </div>
    </section>
  )
}
