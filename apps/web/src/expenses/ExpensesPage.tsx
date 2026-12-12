import { useEffect, useState } from 'react'
import { useLocation, useNavigate } from 'react-router'
import { ExpensesSection } from './ExpensesSection.js'

export function ExpensesPage() {
  const location = useLocation()
  const navigate = useNavigate()
  // Aviso de quem salvou em outra tela ("Gasto salvo.").
  const [written] = useState(() => (location.state as { written?: string } | null)?.written)

  // Sai do histórico: recarregar a página não pode oferecer Desfazer de novo.
  useEffect(() => {
    if (location.state) void navigate(location.pathname, { replace: true, state: null })
  }, [location, navigate])

  return (
    <div className="narrow screen">
      <ExpensesSection written={written} />
    </div>
  )
}
