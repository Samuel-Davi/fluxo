# Decisões de arquitetura (ADR)

Cada decisão importante do Jarvis vira um arquivo curto nesta pasta, para que dê para entender depois por que o código é como é.

## Nome do arquivo

`NNNN-titulo-curto.md`, numerado em sequência: `0001-dinheiro-em-centavos.md`, `0002-datas-na-timezone-do-usuario.md`.

## Formato

```markdown
# NNNN. Título da decisão

- Status: proposta | aceita | substituída por NNNN
- Data: AAAA-MM-DD

## Contexto

O problema, as restrições e as opções consideradas.

## Decisão

O que foi decidido, em uma ou duas frases diretas.

## Consequências

O que fica mais fácil, o que fica mais difícil e o que precisa ser feito por causa disso.
```

## Regras

- Um ADR aceito não é editado: se a decisão mudar, crie um novo e marque o antigo como "substituída por NNNN".
- Candidatos já identificados estão na seção 9 de [`docs/estado-atual.md`](../estado-atual.md).
