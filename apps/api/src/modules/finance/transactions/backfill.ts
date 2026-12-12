import type { PrismaClient } from '../../../generated/prisma/client.js'
import { selfPersonId } from '../refs.js'
import { inUserTransaction, toDateText } from '../write.js'
import { createInstallments } from './installments.js'

// Passo 2.5b: gastos gravados pela tela da Fase 2 não têm parcela, share nem fatura.
// Idempotente: só olha gastos sem parcela. Devolve quantos preencheu.
export async function backfill(prisma: PrismaClient): Promise<number> {
  const where = { kind: 'CARD_EXPENSE', installments: { none: {} } } as const
  const pending = await prisma.transaction.findMany({ where, select: { id: true, userId: true } })

  let done = 0
  for (const { id, userId } of pending) {
    done += await inUserTransaction(prisma, userId, async (tx) => {
      // Confere de novo já dentro da fila: outra execução pode ter passado na frente.
      const row = await tx.transaction.findFirst({
        where: { ...where, id },
        include: { card: true },
      })
      if (!row) return 0
      await createInstallments(tx, userId, {
        transactionId: id,
        card: row.card!,
        purchaseDate: toDateText(row.purchaseDate),
        totalCents: row.totalCents,
        installmentCount: row.installmentCount,
        totals: new Map([[await selfPersonId(tx, userId), row.totalCents]]),
      })
      return 1
    })
  }
  return done
}
