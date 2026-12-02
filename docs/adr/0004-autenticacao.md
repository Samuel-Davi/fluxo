# 0004. Autenticação: e-mail e senha, sessão deslizante e token do Jarvis

- Status: Aceita (complementada pelo 0006; token do Jarvis substituído pelo 0008)
- Data: 2026-10-27

## Contexto

O app Android precisa de login raro (o uso é no celular, várias vezes ao dia).
Depois virão o painel web e o jarvis-claps, que chama a API. Planejado para
depois: Google e biometria.

## Decisão

- Login por e-mail e senha. Senha com Argon2id (recomendado pela OWASP; confirmar
  biblioteca e parâmetros na documentação atual). Limite de tentativas no login e
  mensagem de erro igual para e-mail inexistente e senha errada.
- Sessão deslizante:
  - access token JWT de 15 minutos;
  - refresh token opaco e aleatório, guardado só como hash em `Session`
    (`userId`, `lastUsedAt`, `expiresAt`, `revokedAt`, dispositivo);
  - a cada renovação o refresh token é trocado e a sessão passa a vencer 7 dias
    depois do último uso (inatividade);
  - validade absoluta de 90 dias, depois pede login de novo (valor ajustável);
  - reapresentar um refresh token já trocado revoga a sessão inteira.
- Sair, "sair de todos os dispositivos" e trocar a senha revogam sessões.
- No celular, o refresh token fica no `expo-secure-store`; o access token fica
  só em memória.
- Token do Jarvis: separado, de longa duração e revogável, guardado só como hash
  em `ApiToken` (`userId`, nome, escopos, `lastUsedAt`, `revokedAt`) e mostrado
  uma única vez ao ser criado. Escopos mínimos (leitura, registrar gasto,
  tarefas); nunca excluir dados nem mexer na conta.
- Depois, sem mudar este desenho: Google OAuth como outra forma de abrir uma
  sessão, e biometria no aparelho para liberar o refresh token guardado (ela não
  substitui a validação no servidor).
- O segredo de assinatura do JWT existe só em variável de ambiente.

## Alternativas consideradas

- JWT único renovado a cada ação ou de longa duração: simples, mas um token
  roubado vale enquanto for usado e não há como revogar.
- Cookie de sessão: bom para web, menos prático no mobile; reavaliar no painel web.
- Só Google: não guarda senha, mas depende de conta Google; fica como adição.

## Consequências

- `Session` e `ApiToken` entram no schema antes da migration.
- Login e refresh têm rate limit e testes (401 sem token; refresh reutilizado
  revoga a sessão).
- Os escopos do token do Jarvis limitam o estrago se ele vazar.
