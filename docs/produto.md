# Jarvis — Produto

## Problema

Registrar gastos e atividades pelo celular é lento e trava; na prática só registro pelo computador e no celular apenas consulto. Também quero um assistente por voz que registre e consulte meus dados.

## Para quem

- Agora: só eu.
- Depois: alguns amigos e meu professor como testadores (cadastro por convite).
- Longo prazo: possível produto. Por isso, a arquitetura já nasce multiusuário (todo dado ligado a um usuário), mesmo com cadastro fechado.

## Objetivos (como saberei que deu certo)

1. Todos os meus gastos de um mês registrados no app e batendo com as faturas reais dos cartões.
2. Registrar um gasto pelo celular em menos de 10 segundos (digitando ou por voz), sem travar.
3. Consultas rápidas por voz respondidas corretamente, por exemplo "quanto já gastei de Uber este mês?" e "quanto está a fatura do Nubank?".
4. Usar o app todos os dias por 30 dias seguidos, substituindo o Notion para finanças e atividades.

## Não-objetivos da primeira versão

- Open Finance e integração automática com bancos.
- Investimentos.
- Vários usuários com acesso aberto (só convites, depois).
- App nativo (Android ou iOS): depois, se necessário (ADR 0005).
- Controlar o notebook (isso fica no jarvis-claps, que é outro projeto e consome a API deste app).
- IA paga ou na nuvem no uso diário: frases interpretadas por regras e modelo local (ADR 0007).

## Os 4 riscos

| Risco                    | Dúvida principal                                                                                   | Teste mais barato                                                       |
| ------------------------ | -------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| Valor                    | Vou usar todo dia no lugar do Notion?                                                              | Walking skeleton no celular e usar por 1 semana                         |
| Usabilidade              | Registrar no celular fica abaixo de 10 s?                                                          | Cronometrar 10 registros reais                                          |
| Viabilidade técnica      | O modelo extrai valor, cartão, parcelas e estabelecimento sem errar?                               | 20 frases reais no modelo local e no de nuvem                           |
| Viabilidade do "negócio" | Custo mensal de hospedagem e IA cabe no meu orçamento? Dados de terceiros exigem cuidados de LGPD? | Estimar o custo; listar requisitos de LGPD antes de convidar testadores |

## Meta de tempo (provisória)

- 3 semanas: primeiro gasto registrado pelo celular em produção (walking skeleton).
- 8 semanas: MVP com faturas, parcelas, consultas por voz e tarefas.

## Requisitos que saem daqui

- Multiusuário no modelo de dados desde já (inclusive Invoice com userId).
- Transação com estabelecimento/descrição pesquisável, além da categoria.
- Web responsiva usada no celular já no walking skeleton, não depois (ADR 0005).
