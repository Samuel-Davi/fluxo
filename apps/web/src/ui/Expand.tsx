import { useState, type ReactNode } from 'react'

type Props = {
  summary: ReactNode
  children: ReactNode // só é montado (e buscado) depois do toque
}

export function Expand({ summary, children }: Props) {
  const [open, setOpen] = useState(false)
  return (
    <details className="expand" onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary>{summary}</summary>
      {open && children}
    </details>
  )
}
