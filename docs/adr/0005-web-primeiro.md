# 0005. Web responsiva (PWA) antes do app nativo

- Status: Aceita
- Data: 2026-10-27

## Contexto

O plano original começava pelo app React Native, com voz nativa, e deixava a web
em React para a Fase 6. O objetivo principal agora é conseguir emprego: o projeto
precisa de um link público que qualquer recrutador abra, de CI/CD com GitHub
Actions e, depois, de deploy na AWS. O build Android com a stack nova ainda não
foi validado e é o maior risco técnico do plano antigo. O problema do produto
(registrar pelo celular sem travar) pode ser atacado por uma página web usada no
navegador do celular.

## Decisão

- O primeiro front-end é uma web em React (Vite + TypeScript), responsiva e
  mobile-first, instalável como PWA.
- O walking skeleton é essa web, publicada com deploy automático pelo GitHub
  Actions e usada no navegador do celular.
- O app nativo só será feito se a web não bastar (por exemplo, voz com o
  aparelho bloqueado, notificações confiáveis ou desempenho).

## Alternativas consideradas

- Mobile nativo primeiro (plano original): melhor para voz e notificações, mas
  sem link público para recrutadores, com build Android ainda não validado e com
  mais tempo até a primeira entrega.
- Só PWA, descartando o nativo de vez: fecha uma porta que pode ser necessária
  para voz e lembretes; preferimos adiar a decisão em vez de descartá-la.

## Consequências

- A voz no celular (STT/TTS nativos) e os lembretes com notificação local ficam
  adiados para o fim do story map.
- A autenticação da web usa cookie httpOnly para o refresh token (ADR 0006).
- O pipeline do GitHub Actions passa a publicar a API e a web.
- O `passo-a-passo.md` e o `CLAUDE.md` ficam desatualizados nas partes de mobile
  e precisam ser revistos.
- O mobile nativo, se vier, reaproveita a API e o `packages/shared`.
