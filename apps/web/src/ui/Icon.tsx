const PATHS = {
  home: 'M3 11l9-8 9 8M5 10v10h14V10',
  invoice: 'M3 6h18v12H3zM3 10h18',
  chart: 'M4 20h16M7 16v-5M12 16V5M17 16V9',
  plus: 'M12 5v14M5 12h14',
  income: 'M12 19V5M6 11l6-6 6 6',
  piggy:
    'M19 10c0-3-3-5-7-5S5 7 5 10c0 2 1 3.500 2.500 4.500V18h3v-1.500h3V18h3v-3.500c1-.7 1.500-1.500 1.500-2.500M19 10h2v3h-2M15 9.500h.01M10 5.500h3',
  list: 'M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01',
  sun: 'M12 8a4 4 0 1 0 0 8 4 4 0 1 0 0-8M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.5 1.5M17.5 17.5L19 19M19 5l-1.5 1.5M6.5 17.5L5 19',
  moon: 'M20 14.5A8.5 8.5 0 0 1 9.500 4a8.5 8.5 0 1 0 10.5 10.500z',
  up: 'M5 15l7-7 7 7',
  down: 'M5 9l7 7 7-7',
  left: 'M15 5l-7 7 7 7',
  right: 'M9 5l7 7-7 7',
  check: 'M5 13l4 4L19 7',
  users:
    'M9 4a4 4 0 1 0 0 8 4 4 0 1 0 0-8M2 21a7 7 0 0 1 14 0M16 4a4 4 0 0 1 0 8M18 14a7 7 0 0 1 4 7',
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
