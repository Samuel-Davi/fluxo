import { useHideValues } from './hideValues.js'

// Só a largura da barra; total, pago e falta vêm calculados da API.
// Com os valores ocultos, a barra também não pode revelar quanto foi pago.
export function PaidBar({ paidCents, totalCents }: { paidCents: number; totalCents: number }) {
  const { hidden } = useHideValues()
  const paid = !hidden && totalCents ? Math.round((paidCents * 100) / totalCents) : 0
  return (
    <span
      className="bar"
      role="progressbar"
      aria-label="Pago da fatura"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={hidden ? undefined : paid}
    >
      <span style={{ width: `${paid}%` }} />
    </span>
  )
}
