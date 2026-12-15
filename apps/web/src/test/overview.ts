const invoice = (invoiceId: string, cardId: string, cardName: string, dueDate: string) => ({
  invoiceId,
  cardId,
  cardName,
  dueDate,
  totalCents: 10000,
  paidCents: 2500,
  missingCents: 7500,
  savedCents: 2500,
  toSaveCents: 7500,
  paidOn: null,
})

// Resumo do Início como a API devolve (valores fictícios).
export const overview = {
  status: 200,
  body: {
    month: '2026-12',
    totalCents: 11500,
    paidCents: 2500,
    missingCents: 9000,
    cards: [
      invoice('i1', 'c1', 'BB', '2999-01-10'),
      {
        ...invoice('i2', 'c2', 'PicPay', '2999-01-15'),
        totalCents: 1500,
        paidCents: 0,
        missingCents: 1500,
      },
    ],
    owed: {
      month: '2999-01',
      totalCents: 2500,
      people: [
        {
          personId: 'p2',
          personName: 'Ana',
          totalCents: 2500,
          invoices: [
            {
              invoiceId: 'i2',
              cardId: 'c2',
              cardName: 'PicPay',
              dueDate: '2999-01-15',
              missingCents: 2500,
            },
          ],
        },
      ],
    },
    reminders: [],
    weeks: [
      { startDay: 1, endDay: 7, totalCents: 4500 },
      { startDay: 8, endDay: 14, totalCents: 12300 },
      { startDay: 15, endDay: 21, totalCents: 0 },
      { startDay: 22, endDay: 31, totalCents: 0 },
    ],
  },
}
