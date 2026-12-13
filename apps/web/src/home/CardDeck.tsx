import { useRef, useState, type PointerEvent } from 'react'
import { Link } from 'react-router'
import { formatDate } from '../lib/date.js'
import type { Overview } from '../lib/types.js'
import { BankIcon } from '../ui/BankIcon.js'
import { useMoney } from '../ui/hideValues.js'
import { PaidBar } from '../ui/PaidBar.js'

type Props = {
  cards: Overview['cards']
  selected: number
  onSelect: (index: number) => void
}

// Os cartões, um na frente e o próximo aparecendo. No toque, a rolagem é a do navegador;
// no mouse, arrastar rola do mesmo jeito. Os pontos fazem o mesmo pelo teclado.
export function CardDeck({ cards, selected, onSelect }: Props) {
  const money = useMoney()
  const track = useRef<HTMLUListElement>(null)
  const drag = useRef({ x: 0, left: 0, moved: false })
  const settle = useRef(0)
  const [dragging, setDragging] = useState(false)

  const leftOf = (index: number) => {
    const items = track.current!.children as HTMLCollectionOf<HTMLElement>
    return items[index]!.offsetLeft - items[0]!.offsetLeft
  }
  const nearest = () => {
    const left = track.current!.scrollLeft
    return cards.reduce(
      (best, _, i) => (Math.abs(leftOf(i) - left) < Math.abs(leftOf(best) - left) ? i : best),
      0,
    )
  }
  function show(index: number) {
    onSelect(index)
    track.current?.scrollTo?.({ left: leftOf(index), behavior: 'smooth' })
  }
  // Só escolhe depois que a rolagem para, para não buscar os gastos de cada cartão no caminho.
  function scrolled() {
    clearTimeout(settle.current)
    settle.current = window.setTimeout(() => track.current && onSelect(nearest()), 120)
  }

  function down(event: PointerEvent) {
    if (event.pointerType !== 'mouse') return
    drag.current = { x: event.clientX, left: track.current!.scrollLeft, moved: false }
    setDragging(true)
  }
  function move(event: PointerEvent) {
    if (!dragging) return
    const distance = event.clientX - drag.current.x
    if (Math.abs(distance) > 5) drag.current.moved = true
    track.current!.scrollLeft = drag.current.left - distance
  }
  function up() {
    if (!dragging) return
    setDragging(false)
    if (drag.current.moved) show(nearest())
  }

  return (
    <section aria-label="Seus cartões">
      <ul
        ref={track}
        className={dragging ? 'deck dragging' : 'deck'}
        onScroll={scrolled}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerLeave={up}
        // Quem arrastou não quis abrir a fatura.
        onClickCapture={(event) => {
          if (drag.current.moved) event.preventDefault()
          drag.current.moved = false
        }}
      >
        {cards.map((card, index) => (
          <li key={card.cardId} className={index === selected ? 'front' : undefined}>
            <Link to={`/faturas?fatura=${card.invoiceId}`} draggable={false}>
              <span className="row">
                <strong className="with-bank">
                  <BankIcon name={card.cardName} />
                  {card.cardName}
                </strong>
                <small>vence {formatDate(card.dueDate)}</small>
              </span>
              <span>
                <small>{card.paidOn ? 'Falta receber' : 'Falta pagar'}</small>
                <strong className="amount-due">{money(card.missingCents)}</strong>
              </span>
              <PaidBar paidCents={card.paidCents} totalCents={card.totalCents} />
              <small>
                {card.paidOn
                  ? `Paga em ${formatDate(card.paidOn)}`
                  : `No cofrinho ${money(card.savedCents)} · falta guardar ${money(card.toSaveCents)}`}
              </small>
            </Link>
          </li>
        ))}
      </ul>
      {cards.length > 1 && (
        <div className="dots">
          {cards.map((card, index) => (
            <button
              key={card.cardId}
              type="button"
              aria-label={`Mostrar ${card.cardName}`}
              aria-pressed={index === selected}
              onClick={() => show(index)}
            />
          ))}
        </div>
      )}
    </section>
  )
}
