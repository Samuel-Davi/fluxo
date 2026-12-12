import { siMercadopago, siNubank, siPagseguro, siPicpay } from 'simple-icons'

type Bank = {
  id: string
  match: RegExp // sobre o nome do cartão, sem acentos e em minúsculas
  background: string
  color: string
  path?: string // logo (simple-icons, CC0); sem ele, a sigla
  letters?: string
}

const logo = (id: string, match: RegExp, icon: { path: string; hex: string }, color = '#fff') => ({
  id,
  match,
  path: icon.path,
  background: `#${icon.hex}`,
  color,
})
const initials = (
  id: string,
  match: RegExp,
  letters: string,
  background: string,
  color = '#fff',
) => ({
  id,
  match,
  letters,
  background,
  color,
})

// As marcas são dos respectivos donos; aqui só identificam o cartão da própria pessoa.
const BANKS: Bank[] = [
  logo('nubank', /\b(nubank|nu)\b/, siNubank),
  logo('picpay', /\bpicpay\b/, siPicpay),
  logo('mercadopago', /\bmercado ?pago\b/, siMercadopago, '#0a2540'),
  logo('pagseguro', /\b(pagseguro|pagbank)\b/, siPagseguro, '#1a1a1a'),
  initials('bb', /\b(bb|banco do brasil)\b/, 'BB', '#fae128', '#003da5'),
  initials('bradesco', /\bbradesco\b/, 'B', '#cc092f'),
  initials('itau', /\bitau\b/, 'itaú', '#ec7000'),
  initials('santander', /\bsantander\b/, 'S', '#c40000'),
  initials('caixa', /\bcaixa\b/, 'CX', '#005ca9'),
  initials('inter', /\binter\b/, 'in', '#ea6c00'),
  initials('c6', /\bc6\b/, 'C6', '#242424'),
]

// Selo ao lado do nome do cartão. É enfeite: o nome já está escrito.
export function BankIcon({ name }: { name: string }) {
  const plain = name
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
  const bank = BANKS.find((b) => b.match.test(plain))
  return (
    <span
      className="bank"
      aria-hidden="true"
      data-bank={bank?.id}
      style={bank && { background: bank.background, color: bank.color }}
    >
      {bank?.path ? (
        <svg viewBox="0 0 24 24">
          <path d={bank.path} />
        </svg>
      ) : (
        (bank?.letters ?? name.charAt(0).toUpperCase())
      )}
    </span>
  )
}
