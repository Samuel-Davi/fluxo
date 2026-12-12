const PATHS = {
  home: 'M3 11l9-8 9 8M5 10v10h14V10',
  invoice: 'M3 6h18v12H3zM3 10h18',
  plus: 'M12 5v14M5 12h14',
  income: 'M12 19V5M6 11l6-6 6 6',
  check: 'M5 13l4 4L19 7',
  eye: 'M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12zM12 9a3 3 0 1 0 0 6 3 3 0 1 0 0-6',
  eyeOff:
    'M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12zM12 9a3 3 0 1 0 0 6 3 3 0 1 0 0-6M4 4l16 16',
  logout: 'M15 17l5-5-5-5M20 12H9M9 4H4v16h5',
}

export type IconName = keyof typeof PATHS

// Desenho sempre decorativo: o rótulo fica no botão ou no link.
export function Icon({ name }: { name: IconName }) {
  return (
    <svg aria-hidden="true" className="icon" viewBox="0 0 24 24">
      <path d={PATHS[name]} />
    </svg>
  )
}
